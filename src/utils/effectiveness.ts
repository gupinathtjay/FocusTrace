export type OutcomeCategory =
  | 'SUCCESSFUL_INTERVENTION'
  | 'TASK_COMPLETION'
  | 'PARTIAL_SUCCESS'
  | 'SNOOZED'
  | 'DISMISSED'
  | 'CONTINUED_DISTRACTION'
  | 'EXPIRED'
  | 'INCONCLUSIVE';

export type ConfidenceLevel = 'INSUFFICIENT' | 'LOW' | 'MODERATE' | 'HIGH';

export interface ClassificationInput {
  userResponse: string | null;
  startedFocusSession: boolean;
  focusSessionCompleted: boolean;
  completedRecommendedTask: boolean;
  startedTaskWithoutCompletion: boolean;
  continuedDistraction: boolean;
  elapsedMinutesSinceTrigger: number;
  observationWindowMin: number;
  hasActivitySignals: boolean;
}

export interface ClassificationResult {
  outcomeCategory: OutcomeCategory;
  isConstructive: boolean;
  isResponseAction: boolean;
  isDismissed: boolean;
  isContinuedDistraction: boolean;
}

export function getConfidenceLevel(sampleSize: number, minThreshold = 3): ConfidenceLevel {
  if (sampleSize < minThreshold) return 'INSUFFICIENT';
  if (sampleSize < 6) return 'LOW';
  if (sampleSize < 15) return 'MODERATE';
  return 'HIGH';
}

export function safePercent(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

/**
 * Classifies a single intervention event deterministically into one of 8 outcome categories.
 * Never classifies a dismissed or snoozed reminder as a failure if the user later completes
 * the recommended task or enters a productive focus session within the observation window.
 */
export function classifyInterventionOutcome(input: ClassificationInput): ClassificationResult {
  const resp = input.userResponse;

  // Task completion overrides earlier dismissal / snooze / continuation
  if (input.completedRecommendedTask || resp === 'COMPLETE_TASK') {
    return {
      outcomeCategory: 'TASK_COMPLETION',
      isConstructive: true,
      isResponseAction: resp !== null,
      isDismissed: false,
      isContinuedDistraction: false,
    };
  }

  // User started a task or focus session without completing within observed session
  if (input.startedTaskWithoutCompletion) {
    return {
      outcomeCategory: 'PARTIAL_SUCCESS',
      isConstructive: true,
      isResponseAction: resp !== null,
      isDismissed: false,
      isContinuedDistraction: false,
    };
  }

  // Successful redirection via focus session or constructive app block
  if (input.startedFocusSession || resp === 'START_FOCUS' || resp === 'TEMP_BLOCK') {
    if (input.startedFocusSession && !input.focusSessionCompleted && input.elapsedMinutesSinceTrigger > input.observationWindowMin) {
      return {
        outcomeCategory: 'PARTIAL_SUCCESS',
        isConstructive: true,
        isResponseAction: resp !== null,
        isDismissed: false,
        isContinuedDistraction: false,
      };
    }
    return {
      outcomeCategory: 'SUCCESSFUL_INTERVENTION',
      isConstructive: true,
      isResponseAction: resp !== null,
      isDismissed: false,
      isContinuedDistraction: false,
    };
  }

  if (resp === 'VIEW_TASKS') {
    return {
      outcomeCategory: 'PARTIAL_SUCCESS',
      isConstructive: true,
      isResponseAction: true,
      isDismissed: false,
      isContinuedDistraction: false,
    };
  }

  if (resp === 'SNOOZE') {
    return {
      outcomeCategory: 'SNOOZED',
      isConstructive: false,
      isResponseAction: true,
      isDismissed: false,
      isContinuedDistraction: false,
    };
  }

  if (resp === 'DISMISS') {
    return {
      outcomeCategory: 'DISMISSED',
      isConstructive: false,
      isResponseAction: true,
      isDismissed: true,
      isContinuedDistraction: false,
    };
  }

  if (resp === 'CONTINUE' || input.continuedDistraction) {
    return {
      outcomeCategory: 'CONTINUED_DISTRACTION',
      isConstructive: false,
      isResponseAction: resp !== null,
      isDismissed: false,
      isContinuedDistraction: true,
    };
  }

  if (!input.hasActivitySignals && resp === null) {
    if (input.elapsedMinutesSinceTrigger > input.observationWindowMin) {
      return {
        outcomeCategory: 'EXPIRED',
        isConstructive: false,
        isResponseAction: false,
        isDismissed: false,
        isContinuedDistraction: false,
      };
    }
    return {
      outcomeCategory: 'INCONCLUSIVE',
      isConstructive: false,
      isResponseAction: false,
      isDismissed: false,
      isContinuedDistraction: false,
    };
  }

  return {
    outcomeCategory: 'INCONCLUSIVE',
    isConstructive: false,
    isResponseAction: resp !== null,
    isDismissed: false,
    isContinuedDistraction: false,
  };
}

export interface AnalyticsEventRecord {
  id: string;
  appName: string;
  deviceId: string | null;
  sourcePlatform: string;
  dateKey: string;
  timeOfDay: string;
  hourOfDay: number;
  strictnessLevel: number;
  quoteId: string | null;
  quoteCode?: string | null;
  quoteText?: string | null;
  quoteCategory: string | null;
  aostarStrategy: string | null;
  recommendedTaskId: string | null;
  recommendedTaskTitle: string | null;
  recommendedTaskCategory: string | null;
  outcomeCategory: OutcomeCategory;
  userResponse: string | null;
  startedFocusSession: boolean;
  completedTask: boolean;
  continuedDistraction: boolean;
  snoozedOrDismissed: boolean;
  returnToFocusSec: number | null;
  taskInitiationSec: number | null;
  triggeredAt: string;
}

export interface AggregateMetrics {
  totalValidInterventions: number;
  eligibleInterventions: number;
  responseActions: number;
  focusConversions: number;
  taskCompletions: number;
  dismissals: number;
  continuedDistractions: number;
  measuredReturnsCount: number;
  totalReturnToFocusSec: number;
  responseRate: number | null;
  focusConversionRate: number | null;
  taskCompletionRate: number | null;
  dismissalRate: number | null;
  distractionContinueRate: number | null;
  avgReturnToFocusSec: number | null;
  confidence: ConfidenceLevel;
}

export function computeEffectivenessMetrics(
  records: AnalyticsEventRecord[],
  minThreshold = 3
): AggregateMetrics {
  const valid = records.filter((r) => r.outcomeCategory !== 'INCONCLUSIVE');
  const eligible = records.filter(
    (r) => r.outcomeCategory !== 'INCONCLUSIVE' && r.outcomeCategory !== 'EXPIRED'
  );

  const totalValidInterventions = valid.length;
  const eligibleInterventions = eligible.length;

  const responseActions = valid.filter((r) => r.userResponse !== null).length;
  const focusConversions = eligible.filter((r) => r.startedFocusSession).length;
  const taskCompletions = eligible.filter((r) => r.completedTask).length;
  const dismissals = valid.filter((r) => r.outcomeCategory === 'DISMISSED').length;
  const continuedDistractions = eligible.filter(
    (r) => r.outcomeCategory === 'CONTINUED_DISTRACTION' || r.continuedDistraction
  ).length;

  const measuredReturns = eligible.filter(
    (r) => typeof r.returnToFocusSec === 'number' && r.returnToFocusSec >= 0
  );
  const measuredReturnsCount = measuredReturns.length;
  const totalReturnToFocusSec = measuredReturns.reduce(
    (sum, r) => sum + (r.returnToFocusSec ?? 0),
    0
  );

  return {
    totalValidInterventions,
    eligibleInterventions,
    responseActions,
    focusConversions,
    taskCompletions,
    dismissals,
    continuedDistractions,
    measuredReturnsCount,
    totalReturnToFocusSec,
    responseRate: safePercent(responseActions, totalValidInterventions),
    focusConversionRate: safePercent(focusConversions, eligibleInterventions),
    taskCompletionRate: safePercent(taskCompletions, eligibleInterventions),
    dismissalRate: safePercent(dismissals, totalValidInterventions),
    distractionContinueRate: safePercent(continuedDistractions, eligibleInterventions),
    avgReturnToFocusSec:
      measuredReturnsCount > 0 ? Math.round(totalReturnToFocusSec / measuredReturnsCount) : null,
    confidence: getConfidenceLevel(eligibleInterventions, minThreshold),
  };
}

export interface QuotationPerformanceRow {
  quoteId: string;
  quoteCode: string;
  quoteText: string;
  categorySlug: string;
  timeframe: string;
  displaysCount: number;
  focusStartsCount: number;
  taskCompletionsCount: number;
  returnCount: number;
  dismissalsCount: number;
  continuedDistractionCount: number;
  avgReturnToFocusSec: number | null;
  effectivenessRate: number | null;
  confidenceLevel: ConfidenceLevel;
}

export function computeQuotationPerformance(
  records: AnalyticsEventRecord[],
  minSampleThreshold = 3
): {
  quotes: QuotationPerformanceRow[];
  byCategory: Array<{
    categorySlug: string;
    displaysCount: number;
    focusConversionRate: number | null;
    taskCompletionRate: number | null;
    effectivenessRate: number | null;
    confidence: ConfidenceLevel;
  }>;
  topEffective: QuotationPerformanceRow[];
  leastEffective: QuotationPerformanceRow[];
} {
  const byQuote = new Map<string, AnalyticsEventRecord[]>();
  const byCat = new Map<string, AnalyticsEventRecord[]>();

  for (const r of records) {
    if (!r.quoteId) continue;
    const arr = byQuote.get(r.quoteId) ?? [];
    arr.push(r);
    byQuote.set(r.quoteId, arr);

    const cat = r.quoteCategory || 'career_development';
    const catArr = byCat.get(cat) ?? [];
    catArr.push(r);
    byCat.set(cat, catArr);
  }

  const quotes: QuotationPerformanceRow[] = Array.from(byQuote.entries()).map(([quoteId, list]) => {
    const displays = list.length;
    const focusStarts = list.filter((x) => x.startedFocusSession).length;
    const taskComps = list.filter((x) => x.completedTask).length;
    const constructive = list.filter(
      (x) =>
        x.startedFocusSession ||
        x.completedTask ||
        x.outcomeCategory === 'SUCCESSFUL_INTERVENTION' ||
        x.outcomeCategory === 'TASK_COMPLETION'
    ).length;
    const dismissals = list.filter((x) => x.outcomeCategory === 'DISMISSED').length;
    const contDist = list.filter((x) => x.continuedDistraction).length;
    const returns = list.filter((x) => typeof x.returnToFocusSec === 'number');
    const avgRet =
      returns.length > 0
        ? Math.round(returns.reduce((s, x) => s + (x.returnToFocusSec ?? 0), 0) / returns.length)
        : null;

    const confidenceLevel = getConfidenceLevel(displays, minSampleThreshold);
    const effectivenessRate =
      displays >= minSampleThreshold ? safePercent(constructive, displays) : safePercent(constructive, displays);

    return {
      quoteId,
      quoteCode: list[0].quoteCode || quoteId.slice(0, 6),
      quoteText: list[0].quoteText || 'Motivational prompt',
      categorySlug: list[0].quoteCategory || 'career_development',
      timeframe: list[0].timeOfDay,
      displaysCount: displays,
      focusStartsCount: focusStarts,
      taskCompletionsCount: taskComps,
      returnCount: returns.length,
      dismissalsCount: dismissals,
      continuedDistractionCount: contDist,
      avgReturnToFocusSec: avgRet,
      effectivenessRate,
      confidenceLevel,
    };
  });

  // Never rank a quotation as best/worst if it has fewer than minSampleThreshold displays
  const eligibleForRanking = quotes.filter((q) => q.displaysCount >= minSampleThreshold);
  const sortedDesc = [...eligibleForRanking].sort(
    (a, b) => (b.effectivenessRate ?? -1) - (a.effectivenessRate ?? -1) || b.displaysCount - a.displaysCount
  );
  const topEffective = sortedDesc.slice(0, 5);
  const leastEffective = [...eligibleForRanking]
    .sort((a, b) => (a.effectivenessRate ?? 999) - (b.effectivenessRate ?? 999) || b.displaysCount - a.displaysCount)
    .slice(0, 5);

  const byCategory = Array.from(byCat.entries())
    .map(([categorySlug, list]) => {
      const m = computeEffectivenessMetrics(list, minSampleThreshold);
      const constructive = list.filter((x) => x.startedFocusSession || x.completedTask).length;
      return {
        categorySlug,
        displaysCount: list.length,
        focusConversionRate: m.focusConversionRate,
        taskCompletionRate: m.taskCompletionRate,
        effectivenessRate: safePercent(constructive, list.length),
        confidence: getConfidenceLevel(list.length, minSampleThreshold),
      };
    })
    .sort((a, b) => b.displaysCount - a.displaysCount);

  return { quotes, byCategory, topEffective, leastEffective };
}

export function computeTimeframeAnalytics(records: AnalyticsEventRecord[]) {
  const periods = ['morning', 'afternoon', 'evening', 'night', 'late_night'] as const;
  const rows = periods.map((period) => {
    const subset = records.filter((r) => r.timeOfDay === period);
    const m = computeEffectivenessMetrics(subset, 3);
    const initTimes = subset
      .filter((r) => typeof r.taskInitiationSec === 'number' && r.taskInitiationSec >= 0)
      .map((r) => r.taskInitiationSec!);
    const avgTaskInitiationSec =
      initTimes.length > 0 ? Math.round(initTimes.reduce((s, v) => s + v, 0) / initTimes.length) : null;

    const constructiveCount = subset.filter((r) => r.startedFocusSession || r.completedTask).length;
    return {
      period,
      totalInterventions: subset.length,
      focusConversionRate: m.focusConversionRate,
      taskCompletionRate: m.taskCompletionRate,
      dismissalRate: m.dismissalRate,
      successRate: safePercent(constructiveCount, subset.length),
      avgReturnToFocusSec: m.avgReturnToFocusSec,
      avgTaskInitiationSec,
      confidence: m.confidence,
    };
  });

  const qualified = rows.filter((r) => r.totalInterventions >= 2);
  const mostSuccessfulPeriod =
    qualified.length > 0
      ? [...qualified].sort((a, b) => (b.successRate ?? -1) - (a.successRate ?? -1))[0].period
      : null;
  const mostCommonDistractionPeriod =
    rows.some((r) => r.totalInterventions > 0)
      ? [...rows].sort((a, b) => b.totalInterventions - a.totalInterventions)[0].period
      : null;
  const highestDismissalPeriod =
    qualified.length > 0
      ? [...qualified].sort((a, b) => (b.dismissalRate ?? -1) - (a.dismissalRate ?? -1))[0].period
      : null;
  const highestFocusConversionPeriod =
    qualified.length > 0
      ? [...qualified].sort((a, b) => (b.focusConversionRate ?? -1) - (a.focusConversionRate ?? -1))[0].period
      : null;

  return {
    periods: rows,
    mostSuccessfulPeriod,
    mostCommonDistractionPeriod,
    highestDismissalPeriod,
    highestFocusConversionPeriod,
  };
}

export function computeStrategyLevelComparison(records: AnalyticsEventRecord[]) {
  const levelNames: Record<number, string> = {
    1: 'Level 1: Gentle',
    2: 'Level 2: Moderate',
    3: 'Level 3: Strict',
    4: 'Level 4: Deep Focus',
  };

  const levels = [1, 2, 3, 4].map((level) => {
    const subset = records.filter((r) => r.strictnessLevel === level);
    const m = computeEffectivenessMetrics(subset, 3);
    const constructive = subset.filter((r) => r.startedFocusSession || r.completedTask).length;
    return {
      strictnessLevel: level,
      label: levelNames[level],
      interventionsCount: subset.length,
      ...m,
      successRate: safePercent(constructive, subset.length),
    };
  });

  // Also group by AO* strategy name
  const byAoStar = new Map<string, AnalyticsEventRecord[]>();
  for (const r of records) {
    const key = r.aostarStrategy || `Strictness Level ${r.strictnessLevel}`;
    const arr = byAoStar.get(key) ?? [];
    arr.push(r);
    byAoStar.set(key, arr);
  }

  const aostarStrategies = Array.from(byAoStar.entries()).map(([strategyName, subset]) => {
    const m = computeEffectivenessMetrics(subset, 3);
    const constructive = subset.filter((x) => x.startedFocusSession || x.completedTask).length;
    return {
      strategyName,
      strictnessLevel: subset[0]?.strictnessLevel ?? 2,
      interventionsCount: subset.length,
      ...m,
      successRate: safePercent(constructive, subset.length),
    };
  });

  // Select best level objectively without assuming stricter is always better
  const qualifiedLevels = levels.filter((l) => l.interventionsCount >= 3 && l.successRate !== null);
  const recommendedLevel =
    qualifiedLevels.length > 0
      ? [...qualifiedLevels].sort(
          (a, b) =>
            (b.successRate ?? 0) - (a.dismissalRate ?? 0) * 0.4 - ((a.successRate ?? 0) - (a.dismissalRate ?? 0) * 0.4)
        )[0]
      : null;

  return {
    levels,
    aostarStrategies,
    recommendedLevelSummary: recommendedLevel
      ? `${recommendedLevel.label} currently shows the highest net effectiveness (${recommendedLevel.successRate}% positive response with ${recommendedLevel.dismissalRate ?? 0}% dismissals across n=${recommendedLevel.interventionsCount}).`
      : 'Insufficient multi-level sample size (minimum 3 interventions per level) to recommend an optimal strictness level yet.',
  };
}

export function generateEvidenceBasedInsights(
  records: AnalyticsEventRecord[],
  periodLabel: string
): Array<{ insightKey: string; category: string; message: string; sampleSize: number; periodLabel: string; confidence: ConfidenceLevel }> {
  const insights: Array<{
    insightKey: string;
    category: string;
    message: string;
    sampleSize: number;
    periodLabel: string;
    confidence: ConfidenceLevel;
  }> = [];

  if (records.length < 4) {
    return [
      {
        insightKey: 'insufficient_history',
        category: 'INSUFFICIENT',
        message: 'Not enough historical data to generate a reliable insight yet.',
        sampleSize: records.length,
        periodLabel,
        confidence: 'INSUFFICIENT',
      },
    ];
  }

  const timeAnalytics = computeTimeframeAnalytics(records);
  const morning = timeAnalytics.periods.find((p) => p.period === 'morning');
  const evening = timeAnalytics.periods.find((p) => p.period === 'evening');
  if (
    morning &&
    evening &&
    morning.totalInterventions >= 2 &&
    evening.totalInterventions >= 2 &&
    morning.successRate !== null &&
    evening.successRate !== null &&
    morning.successRate > evening.successRate + 5
  ) {
    insights.push({
      insightKey: 'morning_vs_evening',
      category: 'TIMEFRAME',
      message: `Your morning interventions have a higher task/focus initiation rate (${morning.successRate}%, n=${morning.totalInterventions}) than your evening interventions (${evening.successRate}%, n=${evening.totalInterventions}).`,
      sampleSize: morning.totalInterventions + evening.totalInterventions,
      periodLabel,
      confidence: getConfidenceLevel(morning.totalInterventions + evening.totalInterventions, 4),
    });
  }

  const quoteStats = computeQuotationPerformance(records, 3);
  const progQuotes = quoteStats.byCategory.find((c) => c.categorySlug === 'programming_tech');
  if (progQuotes && progQuotes.displaysCount >= 3 && (progQuotes.focusConversionRate ?? 0) >= 40) {
    insights.push({
      insightKey: 'programming_quotes_focus',
      category: 'QUOTATION',
      message: `Programming-related motivational quotations have been followed by focus sessions in ${progQuotes.focusConversionRate}% of recent records (n=${progQuotes.displaysCount}).`,
      sampleSize: progQuotes.displaysCount,
      periodLabel,
      confidence: progQuotes.confidence,
    });
  }

  const levelStats = computeStrategyLevelComparison(records);
  const moderate = levelStats.levels.find((l) => l.strictnessLevel === 2);
  const strict = levelStats.levels.find((l) => l.strictnessLevel === 3);
  if (
    moderate &&
    strict &&
    moderate.interventionsCount >= 3 &&
    strict.interventionsCount >= 3 &&
    strict.dismissalRate !== null &&
    moderate.dismissalRate !== null &&
    strict.dismissalRate > moderate.dismissalRate
  ) {
    insights.push({
      insightKey: 'strict_vs_moderate_dismissal',
      category: 'STRICTNESS',
      message: `Strict mode has a higher dismissal rate (${strict.dismissalRate}%, n=${strict.interventionsCount}) than Moderate mode (${moderate.dismissalRate}%, n=${moderate.interventionsCount}) in your recorded sessions.`,
      sampleSize: strict.interventionsCount + moderate.interventionsCount,
      periodLabel,
      confidence: getConfidenceLevel(strict.interventionsCount + moderate.interventionsCount, 4),
    });
  }

  // Repeatedly delayed task insight
  const taskCounts = new Map<string, { title: string; count: number; completed: number }>();
  for (const r of records) {
    if (!r.recommendedTaskId || !r.recommendedTaskTitle) continue;
    const prev = taskCounts.get(r.recommendedTaskId) ?? { title: r.recommendedTaskTitle, count: 0, completed: 0 };
    prev.count += 1;
    if (r.completedTask) prev.completed += 1;
    taskCounts.set(r.recommendedTaskId, prev);
  }
  for (const [, t] of taskCounts.entries()) {
    if (t.count >= 3 && t.completed === 0) {
      insights.push({
        insightKey: `delayed_task_${t.title.slice(0, 24)}`,
        category: 'TASK_PATTERN',
        message: `'${t.title}' remained unfinished across ${t.count} interventions. Consider dividing it into smaller 25-minute subtasks.`,
        sampleSize: t.count,
        periodLabel,
        confidence: getConfidenceLevel(t.count, 3),
      });
      break;
    }
  }

  if (insights.length === 0) {
    const overall = computeEffectivenessMetrics(records, 3);
    insights.push({
      insightKey: 'overall_summary',
      category: 'RETURN_TIME',
      message: `Across ${records.length} recorded interventions (${periodLabel}), focus conversion is ${overall.focusConversionRate ?? 0}% and task completion conversion is ${overall.taskCompletionRate ?? 0}%.`,
      sampleSize: records.length,
      periodLabel,
      confidence: overall.confidence,
    });
  }

  return insights;
}
