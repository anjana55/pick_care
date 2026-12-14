import {
  draftActivitiesFromRules,
  draftQuestions,
  matchCarePlanRules,
  slotInShift,
  STARTER_CARE_PLAN_RULES,
  timeInShift,
  type CarePlanDraftContext,
  type CarePlanRuleFields,
} from '@care-platform/shared';
import { parseSuggestions } from './care-plan-drafts.service';

/** The starter rules as installed, with each skill name standing in for its id. */
const rules: (CarePlanRuleFields & { id: string; sortOrder: number })[] = STARTER_CARE_PLAN_RULES.map((r, i) => ({
  id: r.key,
  sortOrder: i,
  active: true,
  triggerSkillIds: r.triggerSkillNames,
  triggerKeywords: r.triggerKeywords,
  careTypes: r.careTypes,
  ask: r.ask,
  activity: r.activity,
}));

const ctx = (over: Partial<CarePlanDraftContext> = {}): CarePlanDraftContext => ({
  careType: 'HOME_SHIFT',
  shift: 'DAY',
  skillIds: [],
  conditions: [],
  ...over,
});
const titles = (list: { title: { en?: string } }[]) => list.map((a) => a.title.en);

describe('draft care plans from the rules', () => {
  it('matches rules by the help asked for and by words in the conditions or description', () => {
    const matched = matchCarePlanRules(
      rules,
      ctx({ skillIds: ['Bathing Assistance'], conditions: ['Type 2 diabetes'], freeText: 'Amma had a stroke last year' }),
    );
    expect(matched.map((r) => r.id)).toEqual(['blood-sugar', 'bathing', 'turning']);
  });

  it('asks about each matching rule with its suggested answer, kept to the shift', () => {
    const qs = draftQuestions(rules, ctx({ skillIds: ['Patient Meal Preparation', 'Bathing Assistance'] }));
    expect(qs.map((q) => [q.ruleId, q.ask, q.times, q.slot])).toEqual([
      ['meals', 'TIMES', ['08:00', '12:30'], null], // 19:30 is after a day shift
      ['bathing', 'SLOT', [], 'MORNING'],
    ]);
  });

  it("uses the client's answers, drops what is not needed, and keeps everything to the shift", () => {
    const context = ctx({ skillIds: ['Medication Assistance', 'Patient Meal Preparation', 'Bathing Assistance', 'Blood Pressure Monitoring'] });
    const out = draftActivitiesFromRules(rules, context, {
      rules: {
        medication: { include: true, times: ['9:00', '21:00', '13:00'] },
        bathing: { include: true, slot: 'EVENING' },
        'blood-pressure': { include: false },
      },
    });
    expect(titles(out)).toEqual(['Give medicines as prescribed', 'Prepare and serve meals', 'Help with bathing']);
    expect(out[0]).toMatchObject({ timing: 'AT_TIMES', times: ['09:00', '13:00'], isCritical: true, origin: 'RULE', ruleId: 'medication' }); // 21:00 is outside
    expect(out[1].times).toEqual(['08:00', '12:30']); // unanswered: the suggestion
    expect(out[2]).toMatchObject({ timing: 'SLOT', slot: 'EVENING' });
  });

  it('keeps a night shift to its own hours: dinner, an early-morning bath, no afternoon item', () => {
    const out = draftActivitiesFromRules(
      rules,
      ctx({ shift: 'NIGHT', skillIds: ['Patient Meal Preparation', 'Bathing Assistance', 'Physiotherapy Assistance'] }),
      {
        rules: { physio: { include: true, slot: 'AFTERNOON' } },
      },
    );
    expect(titles(out)).toEqual(['Prepare and serve meals', 'Help with bathing']);
    expect(out[0].times).toEqual(['19:30']); // breakfast and lunch fall in the day
    expect(out[1].slot).toBe('MORNING'); // 06:00-07:00, before the night shift ends
  });

  it('ignores switched-off rules and rules for other care types', () => {
    const custom = [
      { ...rules[0], active: false },
      { ...rules[1], careTypes: ['HOSPITAL' as const] },
    ];
    expect(matchCarePlanRules(custom, ctx({ skillIds: ['Medication Assistance', 'Insulin Administration'] }))).toEqual([]);
  });

  it('knows which times and parts of the day fall in each shift', () => {
    expect(timeInShift('06:59', 'DAY')).toBe(false);
    expect(timeInShift('07:00', 'DAY')).toBe(true);
    expect(timeInShift('02:00', 'NIGHT')).toBe(true);
    expect(timeInShift('02:00', 'TWENTY_FOUR_HOUR_LIVE_IN')).toBe(true);
    expect(slotInShift('MORNING', 'NIGHT')).toBe(true); // 06:00-07:00 overlaps
    expect(slotInShift('AFTERNOON', 'NIGHT')).toBe(false);
    expect(slotInShift('NIGHT', 'DAY')).toBe(false);
  });
});

describe('AI suggestions', () => {
  it('keeps only usable suggestions, in the client language, inside the shift', () => {
    const out = parseSuggestions(
      {
        activities: [
          { title: 'Eye drops as prescribed', category: 'MEDICATION', timing: 'AT_TIMES', times: ['8:00', '22:00'], isCritical: true },
          { title: 'Evening walk', category: 'MOBILITY', timing: 'SLOT', slot: 'NIGHT' },
          { title: '', category: 'OTHER' },
          { title: 'Read the newspaper together', category: 'NOT_A_CATEGORY', timing: 'ANY' },
          'nonsense',
        ],
      },
      'DAY',
      'en',
    );
    expect(out.map((a) => [a.title.en, a.category, a.timing, a.times, a.isCritical, a.origin])).toEqual([
      ['Eye drops as prescribed', 'MEDICATION', 'AT_TIMES', ['08:00'], true, 'AI'],
      ['Evening walk', 'MOBILITY', 'ANY', [], false, 'AI'], // a night slot can't happen on a day shift
      ['Read the newspaper together', 'OTHER', 'ANY', [], false, 'AI'],
    ]);
  });

  it('copes with no reply at all', () => {
    expect(parseSuggestions(null, 'DAY', 'si')).toEqual([]);
  });
});
