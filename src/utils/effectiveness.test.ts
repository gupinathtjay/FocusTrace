import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyInterventionOutcome,
  computeEffectivenessMetrics,
  computeQuotationPerformance,
  computeStrategyLevelComparison,
  computeTimeframeAnalytics,
  generateEvidenceBasedInsights,
  safePercent,
  type AnalyticsEventRecord,
} from './effectiveness';

function makeRecord(overrides: Partial<AnalyticsEventRecord>): AnalyticsEventRecord {
  return {
    id: `int-${Math.random().toString(36).slice(2, 8)}`,
    appName: 'Instagram',
    deviceId: 'dev-pc',
    sourcePlatform: 'WINDOWS',
    dateKey: '2026-12-07',
    timeOfDay: 'morning',
    hourOfDay: 9,
    strictnessLevel: 2,
    quoteId: 'q-1',
    quoteCode: 'FT-A01',
    quoteText: 'Deep focus builds lasting skill.',
    quoteCategory: 'programming_tech',
    aostarStrategy: 'Moderate Strategy',
    recommendedTaskId: 'task-1',
    recommendedTaskTitle: 'COA Assignment',
    recommendedTaskCategory: 'assignment',
    outcomeCategory: 'SUCCESSFUL_INTERVENTION',
    userResponse: 'START_FOCUS',
    startedFocusSession: true,
    completedTask: false,
    continuedDistraction: false,
    snoozedOrDismissed: false,
    returnToFocusSec: 95,
    taskInitiationSec: 40,
    triggeredAt: new Date().toISOString(),
    ...overrides,
  };
}

test('Outcome classification never marks a dismissed reminder as failure if task is later completed', () => {
  const res = classifyInterventionOutcome({
    userResponse: 'DISMISS',
    startedFocusSession: false,
    focusSessionCompleted: false,
    completedRecommendedTask: true,
    startedTaskWithoutCompletion: false,
    continuedDistraction: false,
    elapsedMinutesSinceTrigger: 12,
    observationWindowMin: 30,
    hasActivitySignals: true,
  });

  assert.equal(res.outcomeCategory, 'TASK_COMPLETION');
  assert.equal(res.isConstructive, true);
  assert.equal(res.isDismissed, false);
});

test('Zero denominators return null rates instead of fabricated percentages', () => {
  assert.equal(safePercent(0, 0), null);
  const empty = computeEffectivenessMetrics([]);
  assert.equal(empty.responseRate, null);
  assert.equal(empty.focusConversionRate, null);
  assert.equal(empty.avgReturnToFocusSec, null);
  assert.equal(empty.confidence, 'INSUFFICIENT');
});

test('Quotation ranking respects minimum sample threshold and excludes single-display luck', () => {
  const records: AnalyticsEventRecord[] = [
    // Single lucky 100% quote (should NOT rank as topEffective)
    makeRecord({ quoteId: 'q-lucky', quoteCode: 'FT-L1', startedFocusSession: true, completedTask: true }),
    // Valid sample quotes (n=3)
    makeRecord({ quoteId: 'q-good', quoteCode: 'FT-G1', startedFocusSession: true }),
    makeRecord({ quoteId: 'q-good', quoteCode: 'FT-G1', startedFocusSession: true }),
    makeRecord({ quoteId: 'q-good', quoteCode: 'FT-G1', outcomeCategory: 'DISMISSED', userResponse: 'DISMISS', startedFocusSession: false }),
    makeRecord({ quoteId: 'q-weak', quoteCode: 'FT-W1', outcomeCategory: 'CONTINUED_DISTRACTION', userResponse: 'CONTINUE', startedFocusSession: false, continuedDistraction: true }),
    makeRecord({ quoteId: 'q-weak', quoteCode: 'FT-W1', outcomeCategory: 'CONTINUED_DISTRACTION', userResponse: 'CONTINUE', startedFocusSession: false, continuedDistraction: true }),
    makeRecord({ quoteId: 'q-weak', quoteCode: 'FT-W1', outcomeCategory: 'DISMISSED', userResponse: 'DISMISS', startedFocusSession: false }),
  ];

  const qp = computeQuotationPerformance(records, 3);
  assert.equal(qp.topEffective[0]?.quoteId, 'q-good');
  assert.equal(qp.topEffective.some((q) => q.quoteId === 'q-lucky'), false);
  assert.equal(qp.leastEffective[0]?.quoteId, 'q-weak');
});

test('Timeframe analytics, level comparison, and insufficient-data insights work deterministically', () => {
  const insufficient = generateEvidenceBasedInsights([makeRecord({})], 'Last 7 days');
  assert.equal(insufficient[0].category, 'INSUFFICIENT');
  assert.match(insufficient[0].message, /Not enough historical data/);

  const rich: AnalyticsEventRecord[] = [
    makeRecord({ timeOfDay: 'morning', strictnessLevel: 2, startedFocusSession: true }),
    makeRecord({ timeOfDay: 'morning', strictnessLevel: 2, startedFocusSession: true, completedTask: true }),
    makeRecord({ timeOfDay: 'morning', strictnessLevel: 2, startedFocusSession: true }),
    makeRecord({ timeOfDay: 'evening', strictnessLevel: 3, outcomeCategory: 'DISMISSED', userResponse: 'DISMISS', startedFocusSession: false, snoozedOrDismissed: true }),
    makeRecord({ timeOfDay: 'evening', strictnessLevel: 3, outcomeCategory: 'DISMISSED', userResponse: 'DISMISS', startedFocusSession: false, snoozedOrDismissed: true }),
    makeRecord({ timeOfDay: 'evening', strictnessLevel: 3, outcomeCategory: 'CONTINUED_DISTRACTION', userResponse: 'CONTINUE', startedFocusSession: false, continuedDistraction: true }),
  ];

  const tf = computeTimeframeAnalytics(rich);
  assert.equal(tf.mostSuccessfulPeriod, 'morning');
  assert.equal(tf.highestDismissalPeriod, 'evening');

  const lvl = computeStrategyLevelComparison(rich);
  assert.match(lvl.recommendedLevelSummary, /Level 2: Moderate/);

  const insights = generateEvidenceBasedInsights(rich, 'Last 7 days');
  assert.ok(insights.some((i) => i.insightKey === 'morning_vs_evening'));
  assert.ok(insights.some((i) => i.insightKey === 'strict_vs_moderate_dismissal'));
});
