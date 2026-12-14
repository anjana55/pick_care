import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID as uuid } from 'crypto';
import { eq } from 'drizzle-orm';
import {
  careActivityCategoryValues,
  careActivityProblems,
  careSlotValues,
  cleanLocalizedText,
  cleanTimes,
  draftActivitiesFromRules,
  draftQuestions,
  DRAFT_MAX_ACTIVITIES,
  DRAFT_NOTES_MAX,
  MAX_CARE_INSTRUCTIONS,
  MAX_CARE_TITLE,
  normalizeCareActivity,
  sameActivity,
  slotInShift,
  timeInShift,
  type CareActivityFields,
  type CarePlanDraft,
  type CarePlanDraftAnswers,
  type CarePlanDraftContext,
  type DraftAiStatus,
  type DraftPlanActivity,
  type DraftQuestion,
  type Locale,
  type ShiftRequirement,
} from '@care-platform/shared';
import { DRIZZLE, type Database } from '../database/database.module';
import { carePlanDrafts, careRequests, patients } from '../database/schema';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { AiSettingsService } from '../ai/ai-settings.service';
import { AiProviderService, AiUnavailableError } from '../ai/ai-provider.service';
import { parseJsonObject } from '../ai/ai-protocol';
import { cleanActivities } from '../care-plans/activity-rows';
import { CarePlanRulesService } from './care-plan-rules.service';
import type { DraftAnswersDto, DraftContextDto, GenerateDraftDto, UpdateDraftDto } from './care-plan-drafts.dto';

type DraftRow = typeof carePlanDrafts.$inferSelect;
type RequestRow = Pick<typeof careRequests.$inferSelect, 'id' | 'patientId' | 'status' | 'careType' | 'schedule' | 'message' | 'language'>;

/** What staff see before there is a draft: what the request already says, to start from. */
export interface StaffDraftView {
  draft: CarePlanDraft | null;
  suggestedContext: CarePlanDraftContext;
}

const SCHEDULE_TO_SHIFT: Record<string, ShiftRequirement> = { DAY: 'DAY', NIGHT: 'NIGHT', LIVE_IN_24H: 'TWENTY_FOUR_HOUR_LIVE_IN', NOT_SURE: 'FLEXIBLE' };
const MAX_AI_SUGGESTIONS = 6;
const CLOSED = new Set(['CLOSED', 'CANCELLED']);

const toDraft = (r: DraftRow): CarePlanDraft => ({
  id: r.id,
  careRequestId: r.careRequestId,
  context: r.context,
  answers: r.answers,
  activities: r.activities,
  notes: r.notes,
  ai: r.ai,
  staffEditedAt: r.staffEditedAt ? r.staffEditedAt.toISOString() : null,
  usedForBookingId: r.usedForBookingId,
  updatedAt: r.updatedAt.toISOString(),
});

function cleanContext(c: DraftContextDto): CarePlanDraftContext {
  const trimmed = (list: string[] | undefined) => [...new Set((list ?? []).map((s) => s.trim()).filter(Boolean))];
  return {
    careType: c.careType ?? null,
    shift: c.shift ?? null,
    skillIds: [...new Set(c.skillIds)],
    skillNames: trimmed(c.skillNames),
    conditions: trimmed(c.conditions),
    freeText: c.freeText?.trim() || null,
  };
}

function cleanAnswers(a: DraftAnswersDto): CarePlanDraftAnswers {
  const rules: CarePlanDraftAnswers['rules'] = {};
  for (const [ruleId, answer] of Object.entries(a.rules ?? {}).slice(0, 60)) {
    if (!answer || typeof answer !== 'object') continue;
    const slot = answer.slot && (careSlotValues as readonly string[]).includes(answer.slot) ? answer.slot : null;
    rules[ruleId] = { include: answer.include !== false, times: cleanTimes(Array.isArray(answer.times) ? answer.times : []), slot };
  }
  return { rules, notes: a.notes?.trim().slice(0, DRAFT_NOTES_MAX) || null };
}

/**
 * Draft care plans, one per care request (see care-plan-drafts.ts in shared).
 *
 * The client answers the questions right after sending a request (Contact, or
 * "find someone for me", also straight after signing up) and may redo them
 * until staff take the draft over. Staff can draft one themselves - on the
 * phone with the client - and edit it freely. The booking's plan is started
 * from it in CarePlansService.
 *
 * The draft is always rebuilt here from the rules and the answers; a client
 * never sends activities. AI (when switched on under Settings > AI) only adds
 * suggestions for what the family wrote in their own words, marked as such.
 */
@Injectable()
export class CarePlanDraftsService {
  private readonly logger = new Logger(CarePlanDraftsService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly rules: CarePlanRulesService,
    private readonly aiSettings: AiSettingsService,
    private readonly ai: AiProviderService,
  ) {}

  // --- client ---------------------------------------------------------------

  async questionsForClient(user: AuthenticatedUser, requestId: string, context: DraftContextDto): Promise<DraftQuestion[]> {
    await this.clientRequest(user, requestId);
    return draftQuestions(await this.rules.list(), cleanContext(context));
  }

  async getForClient(user: AuthenticatedUser, requestId: string): Promise<CarePlanDraft | null> {
    await this.clientRequest(user, requestId);
    const row = await this.row(requestId);
    return row ? toDraft(row) : null;
  }

  async generateForClient(user: AuthenticatedUser, requestId: string, dto: GenerateDraftDto): Promise<CarePlanDraft> {
    const request = await this.clientRequest(user, requestId);
    if (CLOSED.has(request.status)) throw new BadRequestException('This request is closed');
    const existing = await this.row(requestId);
    if (existing?.staffEditedAt || existing?.usedForBookingId) {
      throw new ConflictException('Our team is already working on your care plan - they will go through it with you');
    }
    return this.generate(request, dto, null);
  }

  // --- staff ----------------------------------------------------------------

  async getForStaff(requestId: string): Promise<StaffDraftView> {
    const request = await this.request(requestId);
    const row = await this.row(requestId);
    return { draft: row ? toDraft(row) : null, suggestedContext: row?.context ?? (await this.contextFromRequest(request)) };
  }

  async questionsForStaff(requestId: string, context: DraftContextDto): Promise<DraftQuestion[]> {
    await this.request(requestId);
    return draftQuestions(await this.rules.list(), cleanContext(context));
  }

  async generateForStaff(user: AuthenticatedUser, requestId: string, dto: GenerateDraftDto): Promise<CarePlanDraft> {
    return this.generate(await this.request(requestId), dto, user);
  }

  /** Staff set the list as it should be - their own edits, kept until they redo the questions. */
  async updateByStaff(user: AuthenticatedUser, requestId: string, dto: UpdateDraftDto): Promise<CarePlanDraft> {
    const request = await this.request(requestId);
    const existing = await this.row(requestId);
    const cleaned = cleanActivities(dto.activities);
    const activities: DraftPlanActivity[] = cleaned.map(({ id: _id, ...a }, i) => ({
      ...normalizeCareActivity(a),
      origin: dto.activities[i]?.origin ?? 'STAFF',
      ruleId: dto.activities[i]?.ruleId ?? null,
    }));
    const notes = dto.notes === undefined ? (existing?.notes ?? null) : dto.notes?.trim() || null;
    const now = new Date();
    if (existing) {
      await this.db
        .update(carePlanDrafts)
        .set({ activities, notes, staffEditedAt: now, staffEditedByUserId: user.userId, updatedAt: now })
        .where(eq(carePlanDrafts.id, existing.id));
    } else {
      await this.db.insert(carePlanDrafts).values({
        id: uuid(),
        careRequestId: request.id,
        patientId: request.patientId,
        context: await this.contextFromRequest(request),
        answers: { rules: {}, notes: null },
        activities,
        notes,
        ai: 'NOT_NEEDED',
        staffEditedAt: now,
        staffEditedByUserId: user.userId,
      });
    }
    return toDraft((await this.row(requestId))!);
  }

  // --- generation -----------------------------------------------------------

  /** Rules + answers, then AI suggestions for the family's own words. Replaces the activities; staff = marked as their edit. */
  private async generate(request: RequestRow, dto: GenerateDraftDto, staff: AuthenticatedUser | null): Promise<CarePlanDraft> {
    const context = cleanContext(dto.context);
    const answers = cleanAnswers(dto.answers);
    const fromRules = draftActivitiesFromRules(await this.rules.list(), context, answers);
    const { activities, ai } = await this.withAiSuggestions(context, answers, fromRules, request.language as Locale);
    const notes = answers.notes ?? null;
    const now = new Date();
    const existing = await this.row(request.id);
    const staffFields = staff ? { staffEditedAt: now, staffEditedByUserId: staff.userId } : {};
    if (existing) {
      await this.db
        .update(carePlanDrafts)
        .set({ context, answers, activities, notes, ai, updatedAt: now, ...staffFields })
        .where(eq(carePlanDrafts.id, existing.id));
    } else {
      try {
        await this.db
          .insert(carePlanDrafts)
          .values({ id: uuid(), careRequestId: request.id, patientId: request.patientId, context, answers, activities, notes, ai, ...staffFields });
      } catch {
        // Two submits at once: the other one made it; save over it.
        await this.db
          .update(carePlanDrafts)
          .set({ context, answers, activities, notes, ai, updatedAt: now, ...staffFields })
          .where(eq(carePlanDrafts.careRequestId, request.id));
      }
    }
    return toDraft((await this.row(request.id))!);
  }

  /**
   * AI reads what the family wrote in their own words (the request, their
   * notes, conditions) and suggests activities the rules didn't cover. Never
   * required: switched off, nothing to read, or any failure leaves the
   * rules-only draft. Each suggestion is checked like a staff-entered activity
   * and kept to the shift.
   */
  private async withAiSuggestions(
    context: CarePlanDraftContext,
    answers: CarePlanDraftAnswers,
    drafted: DraftPlanActivity[],
    language: Locale,
  ): Promise<{ activities: DraftPlanActivity[]; ai: DraftAiStatus }> {
    const words = [context.freeText, answers.notes].filter(Boolean).join('\n').trim();
    if (!words && !context.conditions.length) return { activities: drafted, ai: 'NOT_NEEDED' };
    const settings = await this.aiSettings.forFeature('carePlanDrafts').catch(() => null);
    if (!settings) return { activities: drafted, ai: 'OFF' };

    try {
      const reply = await this.ai.chat(settings, {
        json: true,
        temperature: settings.temperature === null ? null : Math.min(settings.temperature, 0.2),
        maxTokens: Math.min(settings.maxTokens, 1500),
        messages: [
          { role: 'system', content: draftPrompt(language) },
          {
            role: 'user',
            content: JSON.stringify({
              careType: context.careType ?? null,
              shift: context.shift ?? null,
              helpAskedFor: context.skillNames ?? [],
              healthConditions: context.conditions,
              familyWrote: words.slice(0, DRAFT_NOTES_MAX),
              alreadyInTheDraft: drafted.map((a) => a.title.en ?? Object.values(a.title)[0]),
            }),
          },
        ],
      });
      const suggestions = parseSuggestions(parseJsonObject(reply.content), context.shift, language).filter((s) => !drafted.some((d) => sameActivity(d, s)));
      return { activities: [...drafted, ...suggestions].slice(0, DRAFT_MAX_ACTIVITIES), ai: 'USED' };
    } catch (err) {
      if (!(err instanceof AiUnavailableError)) this.logger.warn(`Draft care plan AI step failed: ${(err as Error).message}`);
      return { activities: drafted, ai: 'FAILED' };
    }
  }

  // --- lookups --------------------------------------------------------------

  private async row(requestId: string): Promise<DraftRow | null> {
    const [row] = await this.db.select().from(carePlanDrafts).where(eq(carePlanDrafts.careRequestId, requestId)).limit(1);
    return row ?? null;
  }

  private async request(requestId: string): Promise<RequestRow> {
    const [row] = await this.db
      .select({
        id: careRequests.id,
        patientId: careRequests.patientId,
        status: careRequests.status,
        careType: careRequests.careType,
        schedule: careRequests.schedule,
        message: careRequests.message,
        language: careRequests.language,
      })
      .from(careRequests)
      .where(eq(careRequests.id, requestId))
      .limit(1);
    if (!row) throw new NotFoundException('Request not found');
    return row;
  }

  private async clientRequest(user: AuthenticatedUser, requestId: string): Promise<RequestRow> {
    if (user.role !== 'PATIENT_GUARDIAN' || !user.patientId) throw new ForbiddenException('You do not have permission to perform this action');
    const request = await this.request(requestId);
    if (request.patientId !== user.patientId) throw new NotFoundException('Request not found');
    return request;
  }

  /** What the request and the client's sign-up already say: where staff start when there is no draft yet. */
  private async contextFromRequest(request: RequestRow): Promise<CarePlanDraftContext> {
    const [p] = await this.db
      .select({ careNeeds: patients.careNeeds, careSchedule: patients.careSchedule })
      .from(patients)
      .where(eq(patients.id, request.patientId))
      .limit(1);
    const schedule = request.schedule ?? p?.careSchedule ?? null;
    const freeText = [request.message, p?.careNeeds]
      .filter((s): s is string => !!s?.trim())
      .join('\n')
      .trim();
    return {
      careType: request.careType ?? null,
      shift: schedule ? (SCHEDULE_TO_SHIFT[schedule] ?? null) : null,
      skillIds: [],
      skillNames: [],
      conditions: [],
      freeText: freeText ? freeText.slice(0, DRAFT_NOTES_MAX) : null,
    };
  }
}

/** The instructions the model drafts from. Only what the family said; never medical decisions. */
function draftPrompt(language: Locale): string {
  const lang = language === 'si' ? 'Sinhala' : language === 'ta' ? 'Tamil' : 'English';
  return [
    'You help a home-care agency in Sri Lanka draft the daily care plan a caregiver follows.',
    'You get what the family asked for and wrote, and the activities already in the draft.',
    'Suggest only further activities the family stated or clearly implied. Do not repeat what is already in the draft.',
    'Never invent medicines, doses or treatments, and never give medical advice. If the family mentions a medicine, the activity is to give it as prescribed.',
    `Write each title (at most 8 words) and its instructions (one short sentence) in ${lang}.`,
    `Suggest at most ${MAX_AI_SUGGESTIONS}. If there is nothing to add, return an empty list.`,
    'Reply with only a JSON object: {"activities":[{"title":string,"instructions":string,"category":one of ' +
      JSON.stringify(careActivityCategoryValues) +
      ',"timing":"ANY"|"SLOT"|"AT_TIMES","slot":"MORNING"|"AFTERNOON"|"EVENING"|"NIGHT"|null,"times":["HH:MM"],"isCritical":boolean}]}',
    'Use AT_TIMES only when the family gave times, SLOT when they named a part of the day, otherwise ANY. isCritical is true only for medicines and things that are dangerous to miss.',
  ].join('\n');
}

/** The model's suggestions, each checked like a staff-entered activity, kept to the shift. Anything unusable is dropped. */
export function parseSuggestions(json: Record<string, unknown> | null, shift: ShiftRequirement | null | undefined, language: Locale): DraftPlanActivity[] {
  const list = Array.isArray(json?.activities) ? (json!.activities as unknown[]) : [];
  const out: DraftPlanActivity[] = [];
  for (const raw of list.slice(0, MAX_AI_SUGGESTIONS)) {
    if (!raw || typeof raw !== 'object') continue;
    const s = raw as Record<string, unknown>;
    const title = typeof s.title === 'string' ? s.title.trim() : '';
    if (!title) continue;
    const category = (careActivityCategoryValues as readonly string[]).includes(String(s.category)) ? (s.category as CareActivityFields['category']) : 'OTHER';
    let timing: CareActivityFields['timing'] = s.timing === 'AT_TIMES' || s.timing === 'SLOT' ? s.timing : 'ANY';
    const slot = (careSlotValues as readonly string[]).includes(String(s.slot)) ? (s.slot as CareActivityFields['slot']) : null;
    let times = timing === 'AT_TIMES' ? cleanTimes(Array.isArray(s.times) ? s.times.map(String) : []).filter((t) => timeInShift(t, shift)) : [];
    if (timing === 'AT_TIMES' && !times.length) timing = 'ANY';
    if (timing === 'SLOT' && (!slot || !slotInShift(slot, shift))) timing = 'ANY';
    if (timing !== 'AT_TIMES') times = [];
    const activity = normalizeCareActivity({
      category,
      title: cleanLocalizedText({ [language]: title }, MAX_CARE_TITLE),
      instructions: cleanLocalizedText(typeof s.instructions === 'string' ? { [language]: s.instructions } : {}, MAX_CARE_INSTRUCTIONS),
      timing,
      slot: timing === 'SLOT' ? slot : null,
      times,
      daysOfWeek: null,
      isCritical: s.isCritical === true,
      reminderMinutesBefore: null,
      onTimeMinutes: null,
    });
    if (careActivityProblems(activity).length) continue;
    out.push({ ...activity, origin: 'AI', ruleId: null });
  }
  return out;
}
