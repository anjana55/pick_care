import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID as uuid } from 'crypto';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { normalizeKeyword, STARTER_CARE_PLAN_RULES, type CarePlanRule } from '@care-platform/shared';
import { DRIZZLE, type Database } from '../database/database.module';
import { carePlanRules, skills } from '../database/schema';
import { cleanActivities } from '../care-plans/activity-rows';
import type { CarePlanRuleDto } from './care-plan-drafts.dto';

type RuleRow = typeof carePlanRules.$inferSelect;

const toRule = (r: RuleRow): CarePlanRule => ({
  id: r.id,
  key: r.key,
  sortOrder: r.sortOrder,
  active: r.active,
  triggerSkillIds: r.triggerSkillIds ?? [],
  triggerKeywords: r.triggerKeywords ?? [],
  careTypes: r.careTypes ?? [],
  ask: r.ask,
  activity: r.activity,
  updatedAt: r.updatedAt.toISOString(),
});

/**
 * The rules that turn the help a client asked for into draft care plan
 * activities (Settings > Care plans > Drafting rules). A built-in starter set
 * is installed the first time the rules are read on a deployment; from then
 * on admins own them - edit, switch off, reorder, add or remove. A removed
 * rule is only marked deleted, so the starter set is never put back over it.
 */
@Injectable()
export class CarePlanRulesService {
  private readonly logger = new Logger(CarePlanRulesService.name);
  private installed = false;

  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** Every rule not removed, in order. */
  async list(): Promise<CarePlanRule[]> {
    await this.installStarters();
    const rows = await this.db
      .select()
      .from(carePlanRules)
      .where(isNull(carePlanRules.deletedAt))
      .orderBy(asc(carePlanRules.sortOrder), asc(carePlanRules.createdAt));
    return rows.map(toRule);
  }

  async create(dto: CarePlanRuleDto): Promise<CarePlanRule> {
    await this.installStarters();
    const [{ max }] = await this.db.select({ max: sql<number>`COALESCE(MAX(${carePlanRules.sortOrder}), 0)` }).from(carePlanRules);
    const id = uuid();
    await this.db.insert(carePlanRules).values({ id, key: null, ...this.clean(dto), sortOrder: dto.sortOrder ?? Number(max) + 10 });
    return this.get(id);
  }

  async update(id: string, dto: CarePlanRuleDto): Promise<CarePlanRule> {
    await this.get(id);
    await this.db
      .update(carePlanRules)
      .set({ ...this.clean(dto), ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}), updatedAt: new Date() })
      .where(eq(carePlanRules.id, id));
    return this.get(id);
  }

  async remove(id: string): Promise<{ ok: true }> {
    await this.get(id);
    await this.db.update(carePlanRules).set({ deletedAt: new Date(), active: false, updatedAt: new Date() }).where(eq(carePlanRules.id, id));
    return { ok: true };
  }

  async get(id: string): Promise<CarePlanRule> {
    const [row] = await this.db
      .select()
      .from(carePlanRules)
      .where(and(eq(carePlanRules.id, id), isNull(carePlanRules.deletedAt)))
      .limit(1);
    if (!row) throw new NotFoundException('Rule not found');
    return toRule(row);
  }

  private clean(dto: CarePlanRuleDto) {
    const [activity] = cleanActivities([dto.activity]);
    const { id: _id, ...fields } = activity;
    return {
      triggerSkillIds: [...new Set(dto.triggerSkillIds)],
      triggerKeywords: [...new Set(dto.triggerKeywords.map(normalizeKeyword).filter(Boolean))],
      careTypes: [...new Set(dto.careTypes)],
      ask: dto.ask,
      activity: fields,
      active: dto.active,
    };
  }

  /**
   * Installs the starter rules a deployment does not have yet (by key, so a
   * starter rule an admin removed stays removed). Skills are matched by their
   * standard English name; one this deployment doesn't have is left out of
   * that rule's triggers.
   */
  private async installStarters() {
    if (this.installed) return;
    const have = new Set((await this.db.select({ key: carePlanRules.key }).from(carePlanRules)).map((r) => r.key));
    const missing = STARTER_CARE_PLAN_RULES.filter((r) => !have.has(r.key));
    if (missing.length) {
      const names = [...new Set(missing.flatMap((r) => r.triggerSkillNames))];
      const skillRows = names.length ? await this.db.select({ id: skills.id, name: skills.name }).from(skills).where(inArray(skills.name, names)) : [];
      const byName = new Map(skillRows.map((s) => [s.name.toLowerCase(), s.id]));
      const order = STARTER_CARE_PLAN_RULES.map((r) => r.key);
      try {
        await this.db.insert(carePlanRules).values(
          missing.map((r) => ({
            id: uuid(),
            key: r.key,
            sortOrder: (order.indexOf(r.key) + 1) * 10,
            active: true,
            triggerSkillIds: r.triggerSkillNames.map((n) => byName.get(n.toLowerCase())).filter((id): id is string => !!id),
            triggerKeywords: r.triggerKeywords,
            careTypes: r.careTypes,
            ask: r.ask,
            activity: r.activity,
          })),
        );
        this.logger.log(`Installed ${missing.length} starter care plan drafting rules`);
      } catch (err) {
        // Another instance installed them at the same moment (unique key): fine.
        this.logger.debug(`Starter rules not installed here: ${(err as Error).message}`);
      }
    }
    this.installed = true;
  }
}
