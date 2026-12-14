import { mysqlTable, varchar, datetime, mysqlEnum, text, index, json, boolean, int, uniqueIndex } from 'drizzle-orm/mysql-core';
import { sql } from 'drizzle-orm';
import {
  draftAiStatusValues,
  draftQuestionKindValues,
  type CareActivityFields,
  type CarePlanDraftAnswers,
  type CarePlanDraftContext,
  type CareType,
  type DraftPlanActivity,
} from '@care-platform/shared';

/**
 * Draft care plans - see packages/shared/src/types/care-plan-drafts.ts.
 *
 * care_plan_rules: the admin-editable rules that turn the help a client asked
 * for into activities (a built-in starter set is installed the first time the
 * rules are read; removing a rule sets deleted_at so it never comes back).
 *
 * care_plan_drafts: one per care request - what the client's search said, their
 * answers and the drafted activities. Staff edit it and start the booking's
 * plan from it; it is never itself a plan (nothing is due from it).
 */
export const carePlanRules = mysqlTable(
  'care_plan_rules',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    // The starter rule this was installed from; null for admins' own rules.
    key: varchar('key', { length: 40 }),
    sortOrder: int('sort_order').notNull().default(0),
    active: boolean('active').notNull().default(true),
    triggerSkillIds: json('trigger_skill_ids').$type<string[]>().notNull(),
    triggerKeywords: json('trigger_keywords').$type<string[]>().notNull(),
    careTypes: json('care_types').$type<CareType[]>().notNull(),
    ask: mysqlEnum('ask', draftQuestionKindValues).notNull().default('NONE'),
    activity: json('activity').$type<CareActivityFields>().notNull(),
    deletedAt: datetime('deleted_at'),
    createdAt: datetime('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => ({
    keyIdx: uniqueIndex('care_plan_rules_key_idx').on(table.key),
  }),
);

export const carePlanDrafts = mysqlTable(
  'care_plan_drafts',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    careRequestId: varchar('care_request_id', { length: 36 }).notNull(),
    patientId: varchar('patient_id', { length: 36 }).notNull(),
    context: json('context').$type<CarePlanDraftContext>().notNull(),
    answers: json('answers').$type<CarePlanDraftAnswers>().notNull(),
    activities: json('activities').$type<DraftPlanActivity[]>().notNull(),
    notes: text('notes'),
    ai: mysqlEnum('ai', draftAiStatusValues).notNull().default('NOT_NEEDED'),
    staffEditedAt: datetime('staff_edited_at'),
    staffEditedByUserId: varchar('staff_edited_by_user_id', { length: 36 }),
    usedForBookingId: varchar('used_for_booking_id', { length: 36 }),
    createdAt: datetime('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => ({
    requestIdx: uniqueIndex('care_plan_drafts_request_idx').on(table.careRequestId),
    patientIdx: index('care_plan_drafts_patient_idx').on(table.patientId),
  }),
);
