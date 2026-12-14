import type { CareType } from './care-types';
import type { ShiftRequirement } from './public-search';
import { isValidTime } from './bookings';
import { CARE_SLOT_WINDOWS, careActivityProblems, normalizeCareActivity, type CareActivityFields, type CareSlot, type LocalizedText } from './care-plans';

/**
 * Draft care plans: what a client tells us about their day, turned into a
 * first care plan our team then checks and puts on the booking.
 *
 * 1. When a client sends a care request (Contact, or "find someone for me" -
 *    also straight after signing up), the search they ran is the CONTEXT: care
 *    type, shift, the help they picked (skills) and any health conditions or
 *    words they typed.
 * 2. Admin-editable RULES (a built-in starter set) say which care activity
 *    each kind of help or condition brings, and what to ask about it - at
 *    what times, or which part of the day.
 * 3. The client answers those QUESTIONS; the answers and the rules make the
 *    draft (draftActivitiesFromRules). The API may then add AI suggestions for
 *    whatever the client described in their own words.
 * 4. Staff edit the draft - also while on the phone with the client - and
 *    start the booking's plan from it. Until then it is only a draft: nothing
 *    is due and no caregiver sees it.
 *
 * One draft per care request. Everything here is pure, so the API (which
 * always rebuilds the draft itself) and every screen apply the same rules.
 */

/** What a rule asks the client: nothing, the times, or the part of the day. */
export const draftQuestionKindValues = ['NONE', 'TIMES', 'SLOT'] as const;
export type DraftQuestionKind = (typeof draftQuestionKindValues)[number];

/** Where a draft activity came from: a rule, an AI suggestion, or staff. */
export const draftActivityOriginValues = ['RULE', 'AI', 'STAFF'] as const;
export type DraftActivityOrigin = (typeof draftActivityOriginValues)[number];

/** Whether AI added to the draft: it did, it is switched off, it failed (rules only), or there was nothing for it to read. */
export const draftAiStatusValues = ['USED', 'OFF', 'FAILED', 'NOT_NEEDED'] as const;
export type DraftAiStatus = (typeof draftAiStatusValues)[number];

export const DRAFT_MAX_ACTIVITIES = 40;
export const DRAFT_NOTES_MAX = 2000;
export const DRAFT_KEYWORD_MAX = 40;

/** A drafting rule, as admins edit it (Settings > Care plans > Drafting rules). */
export interface CarePlanRuleFields {
  /** The help (skills.id) that brings this activity; any one is enough. */
  triggerSkillIds: string[];
  /** Words looked for in the health conditions and in what the client typed (any one; lower case, part of a word is fine: "diabet"). */
  triggerKeywords: string[];
  /** Only for these care types; empty = any. */
  careTypes: CareType[];
  /** What the client is asked about it. */
  ask: DraftQuestionKind;
  /** The activity it drafts; its times or part of the day are the suggested answer. */
  activity: CareActivityFields;
  active: boolean;
}

export interface CarePlanRule extends CarePlanRuleFields {
  id: string;
  /** The built-in rule this started as; null for rules admins added. */
  key: string | null;
  sortOrder: number;
  updatedAt: string;
}

/** What the client's search (or staff, on the phone) told us - what the rules match on. */
export interface CarePlanDraftContext {
  careType?: CareType | null;
  shift?: ShiftRequirement | null;
  /** The help picked (skills.id). */
  skillIds: string[];
  /** Their names, for staff to read; never matched on. */
  skillNames?: string[];
  /** Health conditions given in the search. */
  conditions: string[];
  /** What the client wrote in their own words (AI Search, the request message). */
  freeText?: string | null;
}

/** One question for the client, from one matching rule. */
export interface DraftQuestion {
  ruleId: string;
  ask: DraftQuestionKind;
  title: LocalizedText;
  category: CareActivityFields['category'];
  isCritical: boolean;
  /** The suggested answer: the rule's times (TIMES), or its part of the day (SLOT). */
  times: string[];
  slot: CareSlot | null;
}

export interface DraftAnswer {
  /** False: "we don't need this". */
  include: boolean;
  /** TIMES questions: 'HH:MM' Colombo times. */
  times?: string[];
  /** SLOT questions. */
  slot?: CareSlot | null;
}

export interface CarePlanDraftAnswers {
  /** By rule id. A question left out takes the suggested answer. */
  rules: Record<string, DraftAnswer>;
  /** Anything else the caregiver should do, in the client's words. */
  notes?: string | null;
}

export interface DraftPlanActivity extends CareActivityFields {
  origin: DraftActivityOrigin;
  ruleId: string | null;
}

export interface CarePlanDraft {
  id: string;
  careRequestId: string;
  context: CarePlanDraftContext;
  answers: CarePlanDraftAnswers;
  activities: DraftPlanActivity[];
  /** Becomes the plan's notes for the caregiver. */
  notes: string | null;
  ai: DraftAiStatus;
  /** When staff last changed it; after that the client can no longer redo the questions. */
  staffEditedAt: string | null;
  /** The booking whose plan was started from it. */
  usedForBookingId: string | null;
  updatedAt: string;
}

/** POST .../care-plan-draft/questions */
export interface DraftQuestionsInput {
  context: CarePlanDraftContext;
}

/** PUT /me/care-requests/:id/care-plan-draft and POST /care-requests/:id/care-plan-draft/generate */
export interface GenerateCarePlanDraftInput {
  context: CarePlanDraftContext;
  answers: CarePlanDraftAnswers;
}

/** PUT /care-requests/:id/care-plan-draft (staff): the list as it should be. */
export interface UpdateCarePlanDraftInput {
  activities: (CareActivityFields & { origin?: DraftActivityOrigin; ruleId?: string | null })[];
  notes?: string | null;
}

/* ------------------------------------------------------------------------ */
/* Shifts                                                                   */
/* ------------------------------------------------------------------------ */

/**
 * The hours each searched shift covers, for keeping only what falls inside it.
 * Live-in, flexible or unknown: the whole day.
 */
export const DRAFT_SHIFT_WINDOWS: Partial<Record<ShiftRequirement, { start: string; end: string }>> = {
  DAY: { start: '07:00', end: '19:00' },
  NIGHT: { start: '19:00', end: '07:00' },
};

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Whether [start, end) on the clock (wrapping past midnight) contains t. */
function within(t: number, start: number, end: number) {
  return start <= end ? t >= start && t < end : t >= start || t < end;
}

export function timeInShift(time: string, shift: ShiftRequirement | null | undefined): boolean {
  const w = shift ? DRAFT_SHIFT_WINDOWS[shift] : undefined;
  if (!w) return true;
  return within(minutes(time), minutes(w.start), minutes(w.end));
}

/** A part of the day falls in the shift when the two overlap at all. */
export function slotInShift(slot: CareSlot, shift: ShiftRequirement | null | undefined): boolean {
  const w = shift ? DRAFT_SHIFT_WINDOWS[shift] : undefined;
  if (!w) return true;
  const s = CARE_SLOT_WINDOWS[slot];
  // Check each hour of the slot against the shift: windows are whole hours.
  const start = minutes(s.start);
  const length = (minutes(s.end) - start + 24 * 60) % (24 * 60) || 24 * 60;
  for (let m = 0; m < length; m += 30) {
    if (within((start + m) % (24 * 60), minutes(w.start), minutes(w.end))) return true;
  }
  return false;
}

/* ------------------------------------------------------------------------ */
/* Rules                                                                    */
/* ------------------------------------------------------------------------ */

/** Lower case, trimmed, one space - how keywords and the text they are looked for in are compared. */
export const normalizeKeyword = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** The rules that apply to this context, in the admins' order. A rule with no triggers at all applies to every draft. */
export function matchCarePlanRules<R extends CarePlanRuleFields & { sortOrder?: number }>(rules: R[], context: CarePlanDraftContext): R[] {
  const skills = new Set(context.skillIds);
  const haystack = normalizeKeyword([...context.conditions, context.freeText ?? ''].join(' \n '));
  return rules
    .filter((r) => r.active)
    .filter((r) => !r.careTypes.length || (!!context.careType && r.careTypes.includes(context.careType)))
    .filter((r) => {
      const keywords = r.triggerKeywords.map(normalizeKeyword).filter(Boolean);
      if (!r.triggerSkillIds.length && !keywords.length) return true;
      return r.triggerSkillIds.some((id) => skills.has(id)) || keywords.some((k) => haystack.includes(k));
    })
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

/** The suggested times of a rule, kept to the shift. */
const suggestedTimes = (rule: CarePlanRuleFields, shift: ShiftRequirement | null | undefined) =>
  rule.activity.times.filter((t) => isValidTime(t) && timeInShift(t, shift));

/**
 * What to ask the client: one question per matching rule whose activity can
 * happen in their shift, with the rule's own times or part of the day as the
 * suggested answer.
 */
export function draftQuestions(rules: (CarePlanRuleFields & { id: string; sortOrder?: number })[], context: CarePlanDraftContext): DraftQuestion[] {
  const out: DraftQuestion[] = [];
  for (const r of matchCarePlanRules(rules, context)) {
    const a = r.activity;
    const times = a.timing === 'AT_TIMES' ? suggestedTimes(r, context.shift) : [];
    if (a.timing === 'AT_TIMES' && r.ask !== 'TIMES' && !times.length) continue;
    if (a.timing === 'SLOT' && r.ask !== 'SLOT' && a.slot && !slotInShift(a.slot, context.shift)) continue;
    out.push({ ruleId: r.id, ask: r.ask, title: a.title, category: a.category, isCritical: a.isCritical, times, slot: a.timing === 'SLOT' ? a.slot : null });
  }
  return out;
}

/** Times as the client typed them: valid, in order, no repeats. */
export function cleanTimes(times: string[] | undefined): string[] {
  return [
    ...new Set(
      (times ?? [])
        .map((t) => t.trim())
        .map((t) => (/^\d:\d\d$/.test(t) ? `0${t}` : t))
        .filter(isValidTime),
    ),
  ].sort();
}

/**
 * The draft's activities from the rules and the client's answers. An answer
 * changes when (times, or part of the day); "not needed" leaves the activity
 * out; a question with no answer takes the suggestion. Whatever falls outside
 * the shift is dropped - a night shift does not get a 12:30 lunch.
 */
export function draftActivitiesFromRules(
  rules: (CarePlanRuleFields & { id: string; sortOrder?: number })[],
  context: CarePlanDraftContext,
  answers: CarePlanDraftAnswers,
): DraftPlanActivity[] {
  const out: DraftPlanActivity[] = [];
  for (const r of matchCarePlanRules(rules, context)) {
    const answer = answers.rules[r.id];
    if (answer && !answer.include) continue;
    const a = { ...r.activity, title: { ...r.activity.title }, instructions: { ...(r.activity.instructions ?? {}) } };

    if (r.ask === 'TIMES') {
      const given = cleanTimes(answer?.times);
      a.timing = 'AT_TIMES';
      a.slot = null;
      a.times = (given.length ? given : cleanTimes(r.activity.times)).filter((t) => timeInShift(t, context.shift));
      if (!a.times.length) continue;
    } else if (r.ask === 'SLOT') {
      const slot = answer?.slot ?? r.activity.slot;
      if (!slot) {
        a.timing = 'ANY';
        a.slot = null;
      } else {
        if (!slotInShift(slot, context.shift)) continue;
        a.timing = 'SLOT';
        a.slot = slot;
      }
      a.times = [];
    } else if (a.timing === 'AT_TIMES') {
      a.times = cleanTimes(a.times).filter((t) => timeInShift(t, context.shift));
      if (!a.times.length) continue;
    } else if (a.timing === 'SLOT' && a.slot && !slotInShift(a.slot, context.shift)) {
      continue;
    }

    const activity = normalizeCareActivity(a);
    if (careActivityProblems(activity).length) continue;
    out.push({ ...activity, origin: 'RULE', ruleId: r.id });
    if (out.length >= DRAFT_MAX_ACTIVITIES) break;
  }
  return out;
}

/** Whether two activities are the same thing (same title in any language), so an AI suggestion doesn't repeat a rule's. */
export function sameActivity(a: Pick<CareActivityFields, 'title'>, b: Pick<CareActivityFields, 'title'>): boolean {
  const titles = (x: Pick<CareActivityFields, 'title'>) =>
    Object.values(x.title ?? {})
      .map((s) => normalizeKeyword(s ?? ''))
      .filter(Boolean);
  const bs = new Set(titles(b));
  return titles(a).some((t) => bs.has(t));
}

/* ------------------------------------------------------------------------ */
/* The built-in starter set                                                 */
/* ------------------------------------------------------------------------ */

/**
 * The rules a new deployment starts with. Skills are named in English (as in
 * the standard skills list) and matched to ids when they are installed;
 * admins change, switch off or add to them from then on.
 */
export interface StarterCarePlanRule extends Omit<CarePlanRuleFields, 'triggerSkillIds' | 'active'> {
  key: string;
  triggerSkillNames: string[];
}

const act = (
  category: CareActivityFields['category'],
  title: LocalizedText,
  instructions: string,
  when: { times?: string[]; slot?: CareSlot },
  isCritical = false,
): CareActivityFields => ({
  category,
  title,
  instructions: { en: instructions },
  timing: when.times ? 'AT_TIMES' : when.slot ? 'SLOT' : 'ANY',
  slot: when.slot ?? null,
  times: when.times ?? [],
  daysOfWeek: null,
  isCritical,
  reminderMinutesBefore: isCritical ? 15 : null,
  onTimeMinutes: null,
});

export const STARTER_CARE_PLAN_RULES: StarterCarePlanRule[] = [
  {
    key: 'medication',
    triggerSkillNames: ['Medication Assistance'],
    triggerKeywords: ['medicine', 'medication', 'tablet'],
    careTypes: [],
    ask: 'TIMES',
    activity: act(
      'MEDICATION',
      { en: 'Give medicines as prescribed', si: 'නියම කළ පරිදි ඖෂධ ලබා දීම', ta: 'பரிந்துரைத்தபடி மருந்து கொடுத்தல்' },
      'Follow the prescription and the family’s instructions. Never change a dose.',
      { times: ['08:00', '20:00'] },
      true,
    ),
  },
  {
    key: 'insulin',
    triggerSkillNames: ['Insulin Administration'],
    triggerKeywords: ['insulin'],
    careTypes: [],
    ask: 'TIMES',
    activity: act(
      'MEDICATION',
      { en: 'Insulin as prescribed', si: 'නියම කළ පරිදි ඉන්සියුලින්', ta: 'பரிந்துரைத்தபடி இன்சுலின்' },
      'Check the dose against the prescription before giving it.',
      { times: ['07:30', '19:30'] },
      true,
    ),
  },
  {
    key: 'blood-sugar',
    triggerSkillNames: ['Blood Sugar Monitoring'],
    triggerKeywords: ['diabet', 'blood sugar'],
    careTypes: [],
    ask: 'TIMES',
    activity: act(
      'VITAL_SIGNS',
      { en: 'Check blood sugar', si: 'රුධිර සීනි මට්ටම පරීක්ෂා කිරීම', ta: 'இரத்தச் சர்க்கரை பரிசோதனை' },
      'Write down the reading. Tell the family at once if it is very high or low.',
      { times: ['07:00', '19:00'] },
      true,
    ),
  },
  {
    key: 'blood-pressure',
    triggerSkillNames: ['Blood Pressure Monitoring'],
    triggerKeywords: ['blood pressure', 'hypertension'],
    careTypes: [],
    ask: 'TIMES',
    activity: act('VITAL_SIGNS', { en: 'Check blood pressure', si: 'රුධිර පීඩනය පරීක්ෂා කිරීම', ta: 'இரத்த அழுத்தப் பரிசோதனை' }, 'Write down the reading.', {
      times: ['08:00', '18:00'],
    }),
  },
  {
    key: 'vitals',
    triggerSkillNames: ['Vital Signs Monitoring'],
    triggerKeywords: [],
    careTypes: [],
    ask: 'SLOT',
    activity: act(
      'VITAL_SIGNS',
      { en: 'Check temperature, pulse and breathing', si: 'උෂ්ණත්වය, නාඩිය සහ හුස්ම පරීක්ෂා කිරීම', ta: 'வெப்பநிலை, நாடி, சுவாசம் பரிசோதனை' },
      'Write down the readings.',
      { slot: 'MORNING' },
    ),
  },
  {
    key: 'meals',
    triggerSkillNames: ['Patient Meal Preparation'],
    triggerKeywords: [],
    careTypes: [],
    ask: 'TIMES',
    activity: act(
      'NUTRITION',
      { en: 'Prepare and serve meals', si: 'ආහාර පිළියෙළ කර ලබා දීම', ta: 'உணவு தயாரித்துப் பரிமாறுதல்' },
      'Follow any diet the family or doctor has set. Note how much was eaten.',
      { times: ['08:00', '12:30', '19:30'] },
    ),
  },
  {
    key: 'tube-feeding',
    triggerSkillNames: ['Tube Feeding'],
    triggerKeywords: ['tube feed', 'ryles', 'peg tube'],
    careTypes: [],
    ask: 'TIMES',
    activity: act(
      'NUTRITION',
      { en: 'Tube feeding', si: 'නළයක් මඟින් ආහාර ලබා දීම', ta: 'குழாய் வழி உணவூட்டல்' },
      'Follow the feeding instructions exactly. Keep the head raised.',
      { times: ['08:00', '12:00', '16:00', '20:00'] },
      true,
    ),
  },
  {
    key: 'bathing',
    triggerSkillNames: ['Bathing Assistance'],
    triggerKeywords: [],
    careTypes: [],
    ask: 'SLOT',
    activity: act(
      'PERSONAL_CARE',
      { en: 'Help with bathing', si: 'ස්නානය කිරීමට උදව් කිරීම', ta: 'குளிக்க உதவுதல்' },
      'A bath, shower or sponge bath, as the person prefers.',
      { slot: 'MORNING' },
    ),
  },
  {
    key: 'diaper',
    triggerSkillNames: ['Adult Diaper Changing'],
    triggerKeywords: ['incontinen', 'diaper'],
    careTypes: [],
    ask: 'TIMES',
    activity: act(
      'PERSONAL_CARE',
      { en: 'Check and change diaper', si: 'ඩයපරය පරීක්ෂා කර මාරු කිරීම', ta: 'டயப்பரைச் சரிபார்த்து மாற்றுதல்' },
      'Keep the skin clean and dry.',
      { times: ['07:00', '11:00', '15:00', '19:00', '23:00', '03:00'] },
    ),
  },
  {
    key: 'catheter',
    triggerSkillNames: ['Catheter Care'],
    triggerKeywords: ['catheter'],
    careTypes: [],
    ask: 'SLOT',
    activity: act(
      'PERSONAL_CARE',
      { en: 'Catheter care', si: 'කැතීටර සත්කාරය', ta: 'வடிகுழாய் பராமரிப்பு' },
      'Clean around the catheter and empty the bag. Tell the family about any change in colour or smell.',
      { slot: 'MORNING' },
      true,
    ),
  },
  {
    key: 'wound',
    triggerSkillNames: ['Wound Care / Dressing'],
    triggerKeywords: ['wound', 'bedsore', 'bed sore', 'ulcer'],
    careTypes: [],
    ask: 'SLOT',
    activity: act(
      'PERSONAL_CARE',
      { en: 'Wound care and dressing', si: 'තුවාල සත්කාරය සහ වෙළුම් බැඳීම', ta: 'காயப் பராமரிப்பும் கட்டும்' },
      'Change the dressing as the nurse or doctor showed.',
      { slot: 'MORNING' },
    ),
  },
  {
    key: 'turning',
    triggerSkillNames: [],
    triggerKeywords: ['bedridden', 'bed ridden', 'bed-bound', 'bed bound', 'paralys', 'stroke'],
    careTypes: [],
    ask: 'TIMES',
    activity: act(
      'MOBILITY',
      { en: 'Turn and reposition', si: 'ඇඳේ ඉරියව්ව වෙනස් කිරීම', ta: 'படுக்கையில் நிலை மாற்றுதல்' },
      'Change position to prevent bedsores. Check the skin on the back and heels.',
      { times: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00', '00:00', '02:00', '04:00', '06:00'] },
      true,
    ),
  },
  {
    key: 'physio',
    triggerSkillNames: ['Physiotherapy Assistance'],
    triggerKeywords: ['physio'],
    careTypes: [],
    ask: 'SLOT',
    activity: act(
      'MOBILITY',
      { en: 'Help with exercises', si: 'ව්‍යායාම සඳහා උදව් කිරීම', ta: 'பயிற்சிகளுக்கு உதவுதல்' },
      'Only the exercises the physiotherapist set.',
      { slot: 'MORNING' },
    ),
  },
  {
    key: 'dementia',
    triggerSkillNames: ['Dementia Care'],
    triggerKeywords: ['dementia', 'alzheimer', 'memory loss'],
    careTypes: [],
    ask: 'NONE',
    activity: act(
      'COMPANIONSHIP',
      { en: 'Company and gentle reminders', si: 'සමීපව සිටීම සහ මෘදු මතක් කිරීම්', ta: 'உடனிருப்பும் மென்மையான நினைவூட்டல்களும்' },
      'Talk, keep to the usual routine and check that doors and gas are off.',
      {},
    ),
  },
  {
    key: 'parkinsons',
    triggerSkillNames: ["Parkinson's Care"],
    triggerKeywords: ['parkinson'],
    careTypes: [],
    ask: 'NONE',
    activity: act(
      'MOBILITY',
      { en: 'Support walking and prevent falls', si: 'ඇවිදීමට සහාය සහ වැටීම් වැළැක්වීම', ta: 'நடக்க உதவியும் விழாமல் தடுப்பும்' },
      'Stay close when they walk or stand up.',
      {},
    ),
  },
];
