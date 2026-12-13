import { prisma } from '../db';
import { emitUserSyncEvent } from '../sync';
import { getLocalTimeParts } from '../../src/utils/calculations';
import {
  classifyInterventionOutcome,
  computeEffectivenessMetrics,
  computeQuotationPerformance,
  computeStrategyLevelComparison,
  computeTimeframeAnalytics,
  generateEvidenceBasedInsights,
  getConfidenceLevel,
  safePercent,
  type AnalyticsEventRecord,
  type OutcomeCategory,
} from '../../src/utils/effectiveness';

export interface InterventionFilterParams {
  range?: 'today' | '7d' | '30d' | '90d' | 'custom';
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  appName?: string;
  quoteCategory?: string;
  strictnessLevel?: number;
  deviceId?: string;
}

function getISOWeekKey(dateKey: string): { weekKey: string; startDate: string; endDate: string } {
  const dt = new Date(`${dateKey}T12:00:00Z`);
  const day = dt.getUTCDay() || 7;
  const thursday = new Date(dt);
  thursday.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);

  const monday = new Date(dt);
  monday.setUTCDate(dt.getUTCDate() - (day - 1));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  return {
    weekKey: `${thursday.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`,
    startDate: monday.toISOString().slice(0, 10),
    endDate: sunday.toISOString().slice(0, 10),
  };
}

function resolveTimeframeBand(hour: number): 'morning' | 'afternoon' | 'evening' | 'night' | 'late_night' {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  if (hour >= 21) return 'night';
  return 'late_night';
}

function shiftDateKey(baseDateKey: string, deltaDays: number): string {
  const dt = new Date(`${baseDateKey}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

/**
 * Loads classified AnalyticsEventRecord entries for a user from the relational store.
 */
async function loadAnalyticsEventRecords(userId: string): Promise<{
  records: AnalyticsEventRecord[];
  deviceNames: Map<string, string>;
}> {
  const [settings, events, quotes, devices] = await Promise.all([
    prisma.userSettings.findUnique({ where: { userId } }),
    prisma.interventionEvent.findMany({
      where: { userId },
      include: {
        results: { orderBy: { recordedAt: 'desc' }, take: 3 },
        outcome: true,
        focusOutcomes: { take: 1 },
      },
      orderBy: { triggeredAt: 'desc' },
    }),
    prisma.motivationalQuote.findMany({
      select: { id: true, code: true, textEn: true, categorySlug: true },
    }),
    prisma.device.findMany({
      where: { userId },
      select: { id: true, name: true, deviceType: true },
    }),
  ]);

  const tz = settings?.timezone || 'Asia/Dhaka';
  const obsWindow = settings?.observationWindowMin ?? 30;
  const quoteMap = new Map(quotes.map((q) => [q.id, q]));
  const deviceNames = new Map(devices.map((d) => [d.id, `${d.name} (${d.deviceType})`]));

  const records: AnalyticsEventRecord[] = events.map((ev) => {
    const local = getLocalTimeParts(tz, ev.triggeredAt);
    const quote = ev.quoteId ? quoteMap.get(ev.quoteId) : undefined;
    const latestResp = ev.results[0]?.actionTaken ?? ev.outcome?.userResponse ?? null;

    const outcomeCat: OutcomeCategory = (ev.outcome?.outcomeCategory as OutcomeCategory) ??
      classifyInterventionOutcome({
        userResponse: latestResp,
        startedFocusSession: ev.startedFocusSession,
        focusSessionCompleted: ev.focusOutcomes[0]?.completed ?? false,
        completedRecommendedTask: ev.completedRecommendedTask,
        startedTaskWithoutCompletion: false,
        continuedDistraction: ev.continuedDistraction,
        elapsedMinutesSinceTrigger: Math.max(0, (Date.now() - ev.triggeredAt.getTime()) / 60000),
        observationWindowMin: ev.observationWindowMin || obsWindow,
        hasActivitySignals: Boolean(latestResp || ev.focusOutcomes.length > 0),
      }).outcomeCategory;

    return {
      id: ev.id,
      appName: ev.appName,
      deviceId: ev.deviceId,
      sourcePlatform: ev.sourcePlatform,
      dateKey: ev.dateKey || local.dateKey,
      timeOfDay: ev.timeOfDay || resolveTimeframeBand(local.hour),
      hourOfDay: typeof ev.hourOfDay === 'number' ? ev.hourOfDay : local.hour,
      strictnessLevel: ev.strictnessLevel,
      quoteId: ev.quoteId,
      quoteCode: quote?.code ?? null,
      quoteText: ev.quoteText || quote?.textEn || null,
      quoteCategory: ev.quoteCategory || quote?.categorySlug || null,
      aostarStrategy: ev.aostarStrategy || `Strictness Level ${ev.strictnessLevel}`,
      recommendedTaskId: ev.recommendedTaskId,
      recommendedTaskTitle: ev.recommendedTaskTitle,
      recommendedTaskCategory: ev.recommendedTaskCategory,
      outcomeCategory: outcomeCat,
      userResponse: latestResp,
      startedFocusSession: ev.outcome?.startedFocusSession ?? ev.startedFocusSession,
      completedTask: ev.outcome?.completedTask ?? ev.completedRecommendedTask,
      continuedDistraction: ev.outcome?.continuedDistraction ?? ev.continuedDistraction,
      snoozedOrDismissed: ev.outcome?.snoozedOrDismissed ?? ev.snoozedOrDismissed,
      returnToFocusSec: ev.outcome?.returnToFocusSec ?? ev.returnToFocusSec ?? null,
      taskInitiationSec: ev.outcome?.taskInitiationSec ?? null,
      triggeredAt: ev.triggeredAt.toISOString(),
    };
  });

  return { records, deviceNames };
}

/**
 * Recomputes deterministic outcomes and rollups across all historical intervention records for a user.
 */
export async function recomputeAnalyticsForUser(
  userId: string,
  options?: { emitSync?: boolean; recordAlgorithmFeedback?: boolean }
) {
  const [settings, events, tasks, focusSessions, activityLogs, quotes] = await Promise.all([
    prisma.userSettings.findUnique({ where: { userId } }),
    prisma.interventionEvent.findMany({
      where: { userId },
      include: { results: { orderBy: { recordedAt: 'desc' } } },
      orderBy: { triggeredAt: 'asc' },
    }),
    prisma.task.findMany({ where: { userId } }),
    prisma.focusSession.findMany({ where: { userId }, orderBy: { startedAt: 'asc' } }),
    prisma.activityLog.findMany({ where: { userId }, orderBy: { startedAt: 'asc' } }),
    prisma.motivationalQuote.findMany({ select: { id: true, code: true, textEn: true, categorySlug: true } }),
  ]);

  const tz = settings?.timezone || 'Asia/Dhaka';
  const obsWindowMin = settings?.observationWindowMin ?? 30;
  const obsWindowMs = obsWindowMin * 60_000;
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const quoteMap = new Map(quotes.map((q) => [q.id, q]));

  const classifiedRecords: AnalyticsEventRecord[] = [];
  const dailyBuckets = new Map<string, AnalyticsEventRecord[]>();

  for (const ev of events) {
    const trigMs = ev.triggeredAt.getTime();
    const windowEndMs = trigMs + obsWindowMs;
    const local = getLocalTimeParts(tz, ev.triggeredAt);
    const dateKey = ev.dateKey || local.dateKey;
    const timeOfDay = ev.timeOfDay || resolveTimeframeBand(local.hour);

    // Latest non-null user response
    const latestResult = ev.results[0] ?? null;
    const userResponse = latestResult?.actionTaken ?? null;

    // Linked focus session (direct link or started within observation window)
    const linkedFocus = focusSessions.find(
      (fs) =>
        fs.interventionId === ev.id ||
        (fs.startedAt.getTime() >= trigMs &&
          fs.startedAt.getTime() <= windowEndMs &&
          (ev.recommendedTaskId === null || fs.taskId === ev.recommendedTaskId))
    );

    // Recommended task status check (also checks later completion after dismiss/snooze!)
    const recTask = ev.recommendedTaskId ? taskMap.get(ev.recommendedTaskId) : undefined;
    const completedViaResult = ev.results.some((r) => r.taskCompleted);
    const completedTaskLater = Boolean(
      recTask &&
        recTask.status === 'COMPLETED' &&
        recTask.completedAt &&
        recTask.completedAt.getTime() >= trigMs - 5000 &&
        (recTask.completedAt.getTime() <= trigMs + Math.max(obsWindowMs, 6 * 3600_000) ||
          recTask.scheduledDate === dateKey)
    );
    const completedRecommendedTask = ev.completedRecommendedTask || completedViaResult || completedTaskLater;

    const startedFocusSession =
      ev.startedFocusSession ||
      Boolean(linkedFocus) ||
      ev.results.some((r) => r.actionTaken === 'START_FOCUS' || r.actionTaken === 'TEMP_BLOCK');

    const focusSessionCompleted = linkedFocus?.status === 'COMPLETED';
    const startedTaskWithoutCompletion = Boolean(
      (recTask && recTask.status === 'IN_PROGRESS' && !completedRecommendedTask) ||
        (linkedFocus && (linkedFocus.status === 'PAUSED' || linkedFocus.status === 'ABANDONED'))
    );

    // Productive vs distraction signals within observation window
    const windowLogs = activityLogs.filter(
      (a) => a.startedAt.getTime() >= trigMs && a.startedAt.getTime() <= windowEndMs
    );
    const productiveLog = windowLogs.find((a) => a.categorySlug === 'productive' || a.sourceType === 'FOCUS_SESSION');
    const sameAppContinuedLog = windowLogs.find(
      (a) =>
        a.appOrDomain.toLowerCase() === ev.appName.toLowerCase() &&
        a.categorySlug === 'entertainment' &&
        a.durationSec >= 45
    );

    const continuedDistraction =
      !completedRecommendedTask &&
      !startedFocusSession &&
      (ev.continuedDistraction || userResponse === 'CONTINUE' || Boolean(sameAppContinuedLog));

    const snoozedOrDismissed =
      !completedRecommendedTask &&
      !startedFocusSession &&
      (userResponse === 'SNOOZE' || userResponse === 'DISMISS' || ev.snoozedOrDismissed);

    const hasActivitySignals = Boolean(
      userResponse || linkedFocus || windowLogs.length > 0 || completedRecommendedTask || startedTaskWithoutCompletion
    );
    const elapsedMinutesSinceTrigger = Math.max(0, (Date.now() - trigMs) / 60000);

    const classification = classifyInterventionOutcome({
      userResponse,
      startedFocusSession,
      focusSessionCompleted,
      completedRecommendedTask,
      startedTaskWithoutCompletion,
      continuedDistraction,
      elapsedMinutesSinceTrigger,
      observationWindowMin: ev.observationWindowMin || obsWindowMin,
      hasActivitySignals,
    });

    // Return to focus time (sec)
    const candidateReturnTimestamps: number[] = [];
    if (linkedFocus && linkedFocus.startedAt.getTime() >= trigMs) {
      candidateReturnTimestamps.push(linkedFocus.startedAt.getTime());
    }
    if (recTask?.completedAt && recTask.completedAt.getTime() >= trigMs) {
      candidateReturnTimestamps.push(recTask.completedAt.getTime());
    }
    if (productiveLog && productiveLog.startedAt.getTime() >= trigMs) {
      candidateReturnTimestamps.push(productiveLog.startedAt.getTime());
    }
    if (latestResult && ['START_FOCUS', 'COMPLETE_TASK', 'TEMP_BLOCK', 'VIEW_TASKS'].includes(latestResult.actionTaken)) {
      candidateReturnTimestamps.push(latestResult.recordedAt.getTime());
    }
    const earliestReturnMs =
      candidateReturnTimestamps.length > 0 ? Math.min(...candidateReturnTimestamps) : null;
    const returnToFocusSec =
      earliestReturnMs !== null
        ? Math.max(1, Math.min(21600, Math.round((earliestReturnMs - trigMs) / 1000)))
        : ev.returnToFocusSec ?? null;

    const taskInitiationSec =
      recTask?.completedAt && recTask.completedAt.getTime() >= trigMs
        ? Math.max(1, Math.min(21600, Math.round((recTask.completedAt.getTime() - trigMs) / 1000)))
        : linkedFocus && linkedFocus.startedAt.getTime() >= trigMs
        ? Math.max(1, Math.min(21600, Math.round((linkedFocus.startedAt.getTime() - trigMs) / 1000)))
        : null;

    const quote = ev.quoteId ? quoteMap.get(ev.quoteId) : undefined;
    const resolvedQuoteCat = ev.quoteCategory || quote?.categorySlug || null;

    await prisma.interventionEvent.update({
      where: { id: ev.id },
      data: {
        dateKey,
        timeOfDay,
        hourOfDay: typeof ev.hourOfDay === 'number' ? ev.hourOfDay : local.hour,
        quoteCategory: resolvedQuoteCat,
        recommendedTaskCategory: ev.recommendedTaskCategory || recTask?.category || null,
        recommendedTaskPriority: ev.recommendedTaskPriority || recTask?.priority || null,
        startedFocusSession,
        completedRecommendedTask,
        continuedDistraction,
        snoozedOrDismissed,
        returnToFocusSec,
      },
    });

    await prisma.interventionOutcome.upsert({
      where: { interventionId: ev.id },
      update: {
        deviceId: ev.deviceId,
        outcomeCategory: classification.outcomeCategory,
        userResponse,
        startedFocusSession,
        completedTask: completedRecommendedTask,
        continuedDistraction: classification.isContinuedDistraction,
        snoozedOrDismissed,
        returnToFocusSec,
        taskInitiationSec,
        observationWindowMin: ev.observationWindowMin || obsWindowMin,
        classifiedAt: new Date(),
      },
      create: {
        userId,
        interventionId: ev.id,
        deviceId: ev.deviceId,
        outcomeCategory: classification.outcomeCategory,
        userResponse,
        startedFocusSession,
        completedTask: completedRecommendedTask,
        continuedDistraction: classification.isContinuedDistraction,
        snoozedOrDismissed,
        returnToFocusSec,
        taskInitiationSec,
        observationWindowMin: ev.observationWindowMin || obsWindowMin,
      },
    });

    const record: AnalyticsEventRecord = {
      id: ev.id,
      appName: ev.appName,
      deviceId: ev.deviceId,
      sourcePlatform: ev.sourcePlatform,
      dateKey,
      timeOfDay,
      hourOfDay: ev.hourOfDay,
      strictnessLevel: ev.strictnessLevel,
      quoteId: ev.quoteId,
      quoteCode: quote?.code ?? null,
      quoteText: ev.quoteText || quote?.textEn || null,
      quoteCategory: resolvedQuoteCat,
      aostarStrategy: ev.aostarStrategy || `Strictness Level ${ev.strictnessLevel}`,
      recommendedTaskId: ev.recommendedTaskId,
      recommendedTaskTitle: ev.recommendedTaskTitle,
      recommendedTaskCategory: ev.recommendedTaskCategory || recTask?.category || null,
      outcomeCategory: classification.outcomeCategory,
      userResponse,
      startedFocusSession,
      completedTask: completedRecommendedTask,
      continuedDistraction: classification.isContinuedDistraction,
      snoozedOrDismissed,
      returnToFocusSec,
      taskInitiationSec,
      triggeredAt: ev.triggeredAt.toISOString(),
    };

    classifiedRecords.push(record);
    const dayArr = dailyBuckets.get(dateKey) ?? [];
    dayArr.push(record);
    dailyBuckets.set(dateKey, dayArr);
  }

  // Upsert FocusSessionOutcome rows
  const evTimeMap = new Map(events.map((e) => [e.id, e.triggeredAt.getTime()]));
  for (const fs of focusSessions) {
    const task = fs.taskId ? taskMap.get(fs.taskId) : undefined;
    const trigMs = fs.interventionId ? evTimeMap.get(fs.interventionId) : undefined;
    const timeToStartSec =
      trigMs !== undefined ? Math.max(0, Math.round((fs.startedAt.getTime() - trigMs) / 1000)) : null;
    await prisma.focusSessionOutcome.upsert({
      where: { focusSessionId: fs.id },
      update: {
        interventionId: fs.interventionId,
        taskId: fs.taskId,
        plannedMin: fs.plannedDurationMin,
        actualSec: fs.actualDurationSec,
        completed: fs.status === 'COMPLETED',
        taskCompleted: task?.status === 'COMPLETED',
        timeToStartSec,
      },
      create: {
        userId,
        focusSessionId: fs.id,
        interventionId: fs.interventionId,
        taskId: fs.taskId,
        plannedMin: fs.plannedDurationMin,
        actualSec: fs.actualDurationSec,
        completed: fs.status === 'COMPLETED',
        taskCompleted: task?.status === 'COMPLETED',
        timeToStartSec,
      },
    });
  }

  // Upsert Aggregate Period Metrics (7d, 30d, 90d, all)
  const todayKey = getLocalTimeParts(tz).dateKey;
  const periods: Array<{ key: string; minDateKey: string | null }> = [
    { key: '7d', minDateKey: shiftDateKey(todayKey, -6) },
    { key: '30d', minDateKey: shiftDateKey(todayKey, -29) },
    { key: '90d', minDateKey: shiftDateKey(todayKey, -89) },
    { key: 'all', minDateKey: null },
  ];

  for (const p of periods) {
    const subset = p.minDateKey
      ? classifiedRecords.filter((r) => r.dateKey >= p.minDateKey!)
      : classifiedRecords;
    const m = computeEffectivenessMetrics(subset, 3);
    await prisma.interventionMetric.upsert({
      where: { userId_periodKey: { userId, periodKey: p.key } },
      update: {
        totalValidInterventions: m.totalValidInterventions,
        eligibleInterventions: m.eligibleInterventions,
        responseActions: m.responseActions,
        focusConversions: m.focusConversions,
        taskCompletions: m.taskCompletions,
        dismissals: m.dismissals,
        continuedDistractions: m.continuedDistractions,
        measuredReturnsCount: m.measuredReturnsCount,
        totalReturnToFocusSec: m.totalReturnToFocusSec,
        responseRate: m.responseRate,
        focusConversionRate: m.focusConversionRate,
        taskCompletionRate: m.taskCompletionRate,
        dismissalRate: m.dismissalRate,
        distractionContinueRate: m.distractionContinueRate,
        avgReturnToFocusSec: m.avgReturnToFocusSec,
        computedAt: new Date(),
      },
      create: {
        userId,
        periodKey: p.key,
        totalValidInterventions: m.totalValidInterventions,
        eligibleInterventions: m.eligibleInterventions,
        responseActions: m.responseActions,
        focusConversions: m.focusConversions,
        taskCompletions: m.taskCompletions,
        dismissals: m.dismissals,
        continuedDistractions: m.continuedDistractions,
        measuredReturnsCount: m.measuredReturnsCount,
        totalReturnToFocusSec: m.totalReturnToFocusSec,
        responseRate: m.responseRate,
        focusConversionRate: m.focusConversionRate,
        taskCompletionRate: m.taskCompletionRate,
        dismissalRate: m.dismissalRate,
        distractionContinueRate: m.distractionContinueRate,
        avgReturnToFocusSec: m.avgReturnToFocusSec,
      },
    });
  }

  // Upsert QuotationPerformance
  const quotePerf = computeQuotationPerformance(classifiedRecords, 3);
  await prisma.quotationPerformance.deleteMany({ where: { userId } });
  for (const qp of quotePerf.quotes) {
    await prisma.quotationPerformance.create({
      data: {
        userId,
        quoteId: qp.quoteId,
        categorySlug: qp.categorySlug,
        timeframe: qp.timeframe,
        displaysCount: qp.displaysCount,
        focusStartsCount: qp.focusStartsCount,
        taskCompletionsCount: qp.taskCompletionsCount,
        returnCount: qp.returnCount,
        dismissalsCount: qp.dismissalsCount,
        continuedDistractionCount: qp.continuedDistractionCount,
        avgReturnToFocusSec: qp.avgReturnToFocusSec,
        effectivenessRate: qp.effectivenessRate,
        confidenceLevel: qp.confidenceLevel,
      },
    });
  }

  // Upsert StrategyPerformance (both strictness levels and AO* strategy branches)
  const stratComp = computeStrategyLevelComparison(classifiedRecords);
  await prisma.strategyPerformance.deleteMany({ where: { userId } });
  for (const lvl of stratComp.levels) {
    if (lvl.interventionsCount === 0) continue;
    await prisma.strategyPerformance.create({
      data: {
        userId,
        strategyKey: `LEVEL_${lvl.strictnessLevel}`,
        strategyName: lvl.label,
        strictnessLevel: lvl.strictnessLevel,
        interventionsCount: lvl.interventionsCount,
        responsesCount: lvl.responseActions,
        focusConversionsCount: lvl.focusConversions,
        taskCompletionsCount: lvl.taskCompletions,
        dismissalsCount: lvl.dismissals,
        continuedDistractionCount: lvl.continuedDistractions,
        avgReturnToFocusSec: lvl.avgReturnToFocusSec,
        successRate: lvl.successRate,
        confidenceLevel: lvl.confidence,
      },
    });
  }
  for (const ao of stratComp.aostarStrategies) {
    await prisma.strategyPerformance.create({
      data: {
        userId,
        strategyKey: `AOSTAR_${ao.strategyName.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
        strategyName: ao.strategyName,
        strictnessLevel: ao.strictnessLevel,
        interventionsCount: ao.interventionsCount,
        responsesCount: ao.responseActions,
        focusConversionsCount: ao.focusConversions,
        taskCompletionsCount: ao.taskCompletions,
        dismissalsCount: ao.dismissals,
        continuedDistractionCount: ao.continuedDistractions,
        avgReturnToFocusSec: ao.avgReturnToFocusSec,
        successRate: ao.successRate,
        confidenceLevel: ao.confidence,
      },
    });
  }

  // Daily / Weekly / Monthly summaries
  await prisma.dailyInterventionSummary.deleteMany({ where: { userId } });
  await prisma.weeklyInterventionSummary.deleteMany({ where: { userId } });
  await prisma.monthlyInterventionSummary.deleteMany({ where: { userId } });

  const weeklyBuckets = new Map<string, { startDate: string; endDate: string; list: AnalyticsEventRecord[] }>();
  const monthlyBuckets = new Map<string, AnalyticsEventRecord[]>();

  for (const [dateKey, list] of dailyBuckets.entries()) {
    const m = computeEffectivenessMetrics(list, 3);
    await prisma.dailyInterventionSummary.create({
      data: {
        userId,
        dateKey,
        totalInterventions: list.length,
        responseActions: m.responseActions,
        focusConversions: m.focusConversions,
        taskCompletions: m.taskCompletions,
        dismissals: m.dismissals,
        continuedDistractions: m.continuedDistractions,
        avgReturnToFocusSec: m.avgReturnToFocusSec,
        responseRate: m.responseRate,
        focusConversionRate: m.focusConversionRate,
        taskCompletionRate: m.taskCompletionRate,
      },
    });

    const wk = getISOWeekKey(dateKey);
    const wEntry = weeklyBuckets.get(wk.weekKey) ?? {
      startDate: wk.startDate,
      endDate: wk.endDate,
      list: [],
    };
    wEntry.list.push(...list);
    weeklyBuckets.set(wk.weekKey, wEntry);

    const monthKey = dateKey.slice(0, 7);
    const mArr = monthlyBuckets.get(monthKey) ?? [];
    mArr.push(...list);
    monthlyBuckets.set(monthKey, mArr);
  }

  for (const [weekKey, entry] of weeklyBuckets.entries()) {
    const m = computeEffectivenessMetrics(entry.list, 3);
    await prisma.weeklyInterventionSummary.create({
      data: {
        userId,
        weekKey,
        startDate: entry.startDate,
        endDate: entry.endDate,
        totalInterventions: entry.list.length,
        responseActions: m.responseActions,
        focusConversions: m.focusConversions,
        taskCompletions: m.taskCompletions,
        dismissals: m.dismissals,
        continuedDistractions: m.continuedDistractions,
        avgReturnToFocusSec: m.avgReturnToFocusSec,
        responseRate: m.responseRate,
        focusConversionRate: m.focusConversionRate,
        taskCompletionRate: m.taskCompletionRate,
      },
    });
  }

  for (const [monthKey, list] of monthlyBuckets.entries()) {
    const m = computeEffectivenessMetrics(list, 3);
    await prisma.monthlyInterventionSummary.create({
      data: {
        userId,
        monthKey,
        totalInterventions: list.length,
        responseActions: m.responseActions,
        focusConversions: m.focusConversions,
        taskCompletions: m.taskCompletions,
        dismissals: m.dismissals,
        continuedDistractions: m.continuedDistractions,
        avgReturnToFocusSec: m.avgReturnToFocusSec,
        responseRate: m.responseRate,
        focusConversionRate: m.focusConversionRate,
        taskCompletionRate: m.taskCompletionRate,
      },
    });
  }

  // Personalized Insights
  const insights = generateEvidenceBasedInsights(classifiedRecords, 'All recorded history');
  await prisma.personalizedInsight.deleteMany({ where: { userId } });
  for (const ins of insights) {
    await prisma.personalizedInsight.create({
      data: {
        userId,
        insightKey: ins.insightKey,
        category: ins.category,
        message: ins.message,
        sampleSize: ins.sampleSize,
        periodLabel: ins.periodLabel,
        confidence: ins.confidence,
      },
    });
  }

  if (options?.recordAlgorithmFeedback) {
    await buildAlgorithmFeedback(userId, true);
  }

  if (options?.emitSync !== false) {
    await emitUserSyncEvent({
      userId,
      eventType: 'analytics:updated',
      entityType: 'InterventionMetric',
      payload: { totalRecords: classifiedRecords.length },
    });
  }

  return classifiedRecords;
}

/**
 * Derives deterministic historical feedback payloads for Python A* and AO* planners.
 * Enforces minimum sample thresholds so single-interaction noise never distorts recommendations.
 */
export async function buildAlgorithmFeedback(userId: string, persistRecord = false) {
  const [{ records }, focusSessions, tasks] = await Promise.all([
    loadAnalyticsEventRecords(userId),
    prisma.focusSession.findMany({ where: { userId } }),
    prisma.task.findMany({ where: { userId } }),
  ]);

  const minSampleThreshold = 3;

  // 1. A* Feedback
  const longSessions = focusSessions.filter((s) => s.plannedDurationMin >= 60);
  const completedLongSessions = longSessions.filter((s) => s.status === 'COMPLETED').length;
  const maxBlockMinutes =
    longSessions.length >= minSampleThreshold && completedLongSessions / longSessions.length < 0.45
      ? 45
      : null;

  // Task completion success window by category
  const catBandStats = new Map<string, Map<string, { total: number; done: number }>>();
  for (const r of records) {
    const cat = r.recommendedTaskCategory || 'study';
    if (!catBandStats.has(cat)) catBandStats.set(cat, new Map());
    const bandMap = catBandStats.get(cat)!;
    const entry = bandMap.get(r.timeOfDay) ?? { total: 0, done: 0 };
    entry.total += 1;
    if (r.completedTask || r.startedFocusSession) entry.done += 1;
    bandMap.set(r.timeOfDay, entry);
  }
  const preferredCategoryWindows: Record<string, string> = {};
  for (const [cat, bandMap] of catBandStats.entries()) {
    let bestBand: string | null = null;
    let bestRate = 0.5;
    for (const [band, st] of bandMap.entries()) {
      if (st.total >= minSampleThreshold) {
        const rate = st.done / st.total;
        if (rate > bestRate) {
          bestRate = rate;
          bestBand = band;
        }
      }
    }
    if (bestBand) preferredCategoryWindows[cat] = bestBand;
  }

  const pendingTaskMap = new Map(
    tasks.filter((t) => t.status !== 'COMPLETED').map((t) => [t.id, t])
  );
  const unfinishedCounts = new Map<string, number>();
  for (const r of records) {
    if (r.recommendedTaskId && pendingTaskMap.has(r.recommendedTaskId) && !r.completedTask) {
      unfinishedCounts.set(r.recommendedTaskId, (unfinishedCounts.get(r.recommendedTaskId) ?? 0) + 1);
    }
  }
  const delayedTaskIds: string[] = [];
  const recommendSplitTaskIds: string[] = [];
  for (const [tid, count] of unfinishedCounts.entries()) {
    if (count >= 2) {
      delayedTaskIds.push(tid);
      const t = pendingTaskMap.get(tid);
      if (t && t.estimatedMinutes >= 60) {
        recommendSplitTaskIds.push(tid);
      }
    }
  }

  const astarFeedback = {
    maxBlockMinutes,
    preferredCategoryWindows,
    delayedTaskIds,
    recommendSplitTaskIds,
  };

  // 2. AO* Feedback
  const blockingEvents = records.filter((r) => r.userResponse === 'TEMP_BLOCK' || r.strictnessLevel >= 3);
  const blockingOverrides = blockingEvents.filter((r) => r.continuedDistraction || r.outcomeCategory === 'DISMISSED').length;
  const blockingOverrideRate =
    blockingEvents.length > 0 ? Math.round((blockingOverrides / blockingEvents.length) * 1000) / 1000 : null;

  const quoteEvents = records.filter((r) => Boolean(r.quoteId));
  const quoteFocusCount = quoteEvents.filter((r) => r.startedFocusSession).length;
  const quotePlusFocusConversionRate =
    quoteEvents.length > 0 ? Math.round((quoteFocusCount / quoteEvents.length) * 1000) / 1000 : null;

  const deadlineEvents = records.filter((r) => r.strictnessLevel >= 3 || r.completedTask);
  const deadlineConvCount = deadlineEvents.filter((r) => r.completedTask || r.startedFocusSession).length;
  const deadlineWarningConversionRate =
    deadlineEvents.length > 0 ? Math.round((deadlineConvCount / deadlineEvents.length) * 1000) / 1000 : null;

  const strategyComp = computeStrategyLevelComparison(records);
  const strategyStats: Record<string, { sampleSize: number; successRate: number | null }> = {};
  for (const s of strategyComp.aostarStrategies) {
    strategyStats[s.strategyName] = {
      sampleSize: s.interventionsCount,
      successRate: s.successRate !== null ? Math.round((s.successRate / 100) * 1000) / 1000 : null,
    };
  }

  const aostarFeedback = {
    minSampleThreshold,
    blockingOverrideRate,
    blockingSamples: blockingEvents.length,
    quotePlusFocusConversionRate,
    quoteFocusSamples: quoteEvents.length,
    deadlineWarningConversionRate,
    deadlineWarningSamples: deadlineEvents.length,
    strategyStats,
  };

  if (persistRecord && (records.length >= minSampleThreshold || longSessions.length >= minSampleThreshold)) {
    const recentCount = await prisma.algorithmFeedbackRecord.count({
      where: {
        userId,
        recordedAt: { gte: new Date(Date.now() - 10_000) },
      },
    });
    if (recentCount === 0) {
      await prisma.algorithmFeedbackRecord.createMany({
        data: [
          {
            userId,
            algorithm: 'A_STAR',
            parameterKey: 'schedule_adaptation',
            adjustmentSummary:
              maxBlockMinutes
                ? `Capped initial session suggestion to ${maxBlockMinutes}m; delayed tasks=${delayedTaskIds.length}`
                : `Preferred category windows=${Object.keys(preferredCategoryWindows).length}; delayed tasks=${delayedTaskIds.length}`,
            evidenceSampleSize: Math.max(records.length, longSessions.length),
            confidence: getConfidenceLevel(Math.max(records.length, longSessions.length), minSampleThreshold),
            payloadJson: JSON.stringify(astarFeedback),
          },
          {
            userId,
            algorithm: 'AO_STAR',
            parameterKey: 'strategy_weighting',
            adjustmentSummary: `Quote+Focus conv=${
              quotePlusFocusConversionRate !== null ? Math.round(quotePlusFocusConversionRate * 100) + '%' : 'N/A'
            } (n=${quoteEvents.length}); Blocking overrides=${
              blockingOverrideRate !== null ? Math.round(blockingOverrideRate * 100) + '%' : 'N/A'
            } (n=${blockingEvents.length})`,
            evidenceSampleSize: records.length,
            confidence: getConfidenceLevel(records.length, minSampleThreshold),
            payloadJson: JSON.stringify(aostarFeedback),
          },
        ],
      });
    }
  }

  return { astarFeedback, aostarFeedback };
}

/**
 * Returns complete, filtered Intervention Effectiveness Analytics payload for the dashboard & APIs.
 */
export async function getFilteredInterventionAnalytics(
  userId: string,
  filters: InterventionFilterParams = {}
) {
  const [settings, { records, deviceNames }, feedbackRecords] = await Promise.all([
    prisma.userSettings.findUnique({ where: { userId } }),
    loadAnalyticsEventRecords(userId),
    prisma.algorithmFeedbackRecord.findMany({
      where: { userId },
      orderBy: { recordedAt: 'desc' },
      take: 10,
    }),
  ]);

  const tz = settings?.timezone || 'Asia/Dhaka';
  const todayKey = getLocalTimeParts(tz).dateKey;
  const range = filters.range || '30d';

  let startKey: string | null = null;
  let endKey: string | null = todayKey;
  let periodLabel = 'Last 30 days';

  if (range === 'today') {
    startKey = todayKey;
    endKey = todayKey;
    periodLabel = `Today (${todayKey})`;
  } else if (range === '7d') {
    startKey = shiftDateKey(todayKey, -6);
    periodLabel = 'Last 7 days';
  } else if (range === '30d') {
    startKey = shiftDateKey(todayKey, -29);
    periodLabel = 'Last 30 days';
  } else if (range === '90d') {
    startKey = shiftDateKey(todayKey, -89);
    periodLabel = 'Last 90 days';
  } else if (range === 'custom') {
    startKey = filters.startDate || null;
    endKey = filters.endDate || null;
    periodLabel = `${startKey || '...'} to ${endKey || '...'}`;
  }

  const filtered = records.filter((r) => {
    if (startKey && r.dateKey < startKey) return false;
    if (endKey && r.dateKey > endKey) return false;
    if (filters.appName && filters.appName !== 'ALL' && r.appName.toLowerCase() !== filters.appName.toLowerCase()) {
      return false;
    }
    if (filters.quoteCategory && filters.quoteCategory !== 'ALL' && r.quoteCategory !== filters.quoteCategory) {
      return false;
    }
    if (typeof filters.strictnessLevel === 'number' && r.strictnessLevel !== filters.strictnessLevel) {
      return false;
    }
    if (filters.deviceId && filters.deviceId !== 'ALL' && r.deviceId !== filters.deviceId) {
      return false;
    }
    return true;
  });

  const overviewMetrics = computeEffectivenessMetrics(filtered, 3);

  // Outcome distribution across all 8 defined categories
  const allOutcomes: OutcomeCategory[] = [
    'SUCCESSFUL_INTERVENTION',
    'TASK_COMPLETION',
    'PARTIAL_SUCCESS',
    'SNOOZED',
    'DISMISSED',
    'CONTINUED_DISTRACTION',
    'EXPIRED',
    'INCONCLUSIVE',
  ];
  const outcomeCounts = new Map<OutcomeCategory, number>(allOutcomes.map((o) => [o, 0]));
  for (const r of filtered) {
    outcomeCounts.set(r.outcomeCategory, (outcomeCounts.get(r.outcomeCategory) ?? 0) + 1);
  }
  const outcomeDistribution = allOutcomes.map((category) => {
    const count = outcomeCounts.get(category) ?? 0;
    return {
      category,
      count,
      percentage: safePercent(count, filtered.length),
    };
  });

  // Daily, weekly, monthly trend series from filtered events
  const byDay = new Map<string, AnalyticsEventRecord[]>();
  const byWeek = new Map<string, { startDate: string; endDate: string; list: AnalyticsEventRecord[] }>();
  const byMonth = new Map<string, AnalyticsEventRecord[]>();

  for (const r of filtered) {
    const dArr = byDay.get(r.dateKey) ?? [];
    dArr.push(r);
    byDay.set(r.dateKey, dArr);

    const wk = getISOWeekKey(r.dateKey);
    const wObj = byWeek.get(wk.weekKey) ?? { startDate: wk.startDate, endDate: wk.endDate, list: [] };
    wObj.list.push(r);
    byWeek.set(wk.weekKey, wObj);

    const mk = r.dateKey.slice(0, 7);
    const mArr = byMonth.get(mk) ?? [];
    mArr.push(r);
    byMonth.set(mk, mArr);
  }

  const dailyTrend = Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, list]) => ({
      dateKey,
      totalInterventions: list.length,
      ...computeEffectivenessMetrics(list, 3),
    }));

  const weeklyTrend = Array.from(byWeek.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekKey, entry]) => ({
      weekKey,
      startDate: entry.startDate,
      endDate: entry.endDate,
      totalInterventions: entry.list.length,
      ...computeEffectivenessMetrics(entry.list, 3),
    }));

  const monthlyTrend = Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, list]) => ({
      monthKey,
      totalInterventions: list.length,
      ...computeEffectivenessMetrics(list, 3),
    }));

  // Quotations + quote timeframe breakdown
  const quotationsBase = computeQuotationPerformance(filtered, 3);
  const byQuoteTimeframeMap = new Map<string, AnalyticsEventRecord[]>();
  for (const r of filtered) {
    if (!r.quoteId) continue;
    const arr = byQuoteTimeframeMap.get(r.timeOfDay) ?? [];
    arr.push(r);
    byQuoteTimeframeMap.set(r.timeOfDay, arr);
  }
  const quoteByTimeframe = (['morning', 'afternoon', 'evening', 'night', 'late_night'] as const).map((period) => {
    const list = byQuoteTimeframeMap.get(period) ?? [];
    const m = computeEffectivenessMetrics(list, 3);
    const constructive = list.filter((x) => x.startedFocusSession || x.completedTask).length;
    return {
      period,
      displaysCount: list.length,
      focusConversionRate: m.focusConversionRate,
      taskCompletionRate: m.taskCompletionRate,
      effectivenessRate: safePercent(constructive, list.length),
      confidence: getConfidenceLevel(list.length, 3),
    };
  });

  // Timeframe & 7x5 Heatmap (Sun..Sat or Mon..Sun x 5 bands)
  const timeframes = computeTimeframeAnalytics(filtered);
  const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const heatmapCounts: Record<string, Record<string, number>> = {};
  for (const wd of weekdayNames) {
    heatmapCounts[wd] = { morning: 0, afternoon: 0, evening: 0, night: 0, late_night: 0 };
  }
  for (const r of filtered) {
    const dt = new Date(`${r.dateKey}T12:00:00Z`);
    const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
    const monIdx = (jsDay + 6) % 7;
    const wd = weekdayNames[monIdx];
    heatmapCounts[wd][r.timeOfDay] = (heatmapCounts[wd][r.timeOfDay] ?? 0) + 1;
  }
  const distractionHeatmap = weekdayNames.map((day) => ({
    day,
    ...heatmapCounts[day],
  }));

  // Strategy comparison (Levels 1-4 + AO*)
  const strategies = computeStrategyLevelComparison(filtered);

  // A* recommendation effectiveness
  const withAstarRec = filtered.filter((r) => Boolean(r.recommendedTaskId));
  const astarCompletedCount = withAstarRec.filter((r) => r.completedTask).length;
  const astarFocusStartedCount = withAstarRec.filter((r) => r.startedFocusSession).length;
  const delayedTaskMap = new Map<string, { taskId: string; title: string; attempts: number; completed: number }>();
  for (const r of withAstarRec) {
    if (!r.recommendedTaskId) continue;
    const displayTitle = (r.recommendedTaskTitle || 'Recommended task').trim();
    const groupKey = displayTitle.toLowerCase();
    const cur = delayedTaskMap.get(groupKey) ?? {
      taskId: r.recommendedTaskId,
      title: displayTitle,
      attempts: 0,
      completed: 0,
    };
    cur.attempts += 1;
    if (r.completedTask) cur.completed += 1;
    delayedTaskMap.set(groupKey, cur);
  }
  const taskAdaptationRows = Array.from(delayedTaskMap.values())
    .sort((a, b) => b.attempts - a.attempts)
    .slice(0, 8);

  // Filter dropdown options derived from full history
  const distinctApps = Array.from(new Set(records.map((r) => r.appName))).sort();
  const distinctQuoteCats = Array.from(
    new Set(records.map((r) => r.quoteCategory).filter((x): x is string => Boolean(x)))
  ).sort();
  const distinctDevices = Array.from(deviceNames.entries()).map(([id, label]) => ({ id, label }));

  const insights = generateEvidenceBasedInsights(filtered, periodLabel);

  return {
    filtersApplied: {
      range,
      startDate: startKey,
      endDate: endKey,
      appName: filters.appName || 'ALL',
      quoteCategory: filters.quoteCategory || 'ALL',
      strictnessLevel: filters.strictnessLevel ?? null,
      deviceId: filters.deviceId || 'ALL',
      periodLabel,
    },
    filterOptions: {
      apps: distinctApps,
      quoteCategories: distinctQuoteCats,
      devices: distinctDevices,
      strictnessLevels: [1, 2, 3, 4],
    },
    methodologyNote:
      'Metrics represent observed associations across your recorded interventions within the configured observation window. Correlation does not imply causation.',
    overview: {
      totalInterventions: filtered.length,
      ...overviewMetrics,
      outcomeDistribution,
    },
    trends: {
      daily: dailyTrend,
      weekly: weeklyTrend,
      monthly: monthlyTrend,
    },
    quotations: {
      ...quotationsBase,
      byTimeframe: quoteByTimeframe,
      minSampleThreshold: 3,
    },
    timeframes: {
      ...timeframes,
      distractionHeatmap,
    },
    strategies,
    astarEffectiveness: {
      totalRecommendations: withAstarRec.length,
      completedCount: astarCompletedCount,
      focusStartedCount: astarFocusStartedCount,
      completionRate: safePercent(astarCompletedCount, withAstarRec.length),
      focusStartRate: safePercent(astarFocusStartedCount, withAstarRec.length),
      confidence: getConfidenceLevel(withAstarRec.length, 3),
      taskBreakdown: taskAdaptationRows,
      recentFeedbackRecords: feedbackRecords.map((f) => ({
        id: f.id,
        algorithm: f.algorithm,
        parameterKey: f.parameterKey,
        adjustmentSummary: f.adjustmentSummary,
        evidenceSampleSize: f.evidenceSampleSize,
        confidence: f.confidence,
        recordedAt: f.recordedAt.toISOString(),
      })),
    },
    insights,
    recentEvents: filtered.slice(0, 50).map((r) => ({
      ...r,
      deviceLabel: r.deviceId ? deviceNames.get(r.deviceId) || r.sourcePlatform : r.sourcePlatform,
    })),
    settings: {
      observationWindowMin: settings?.observationWindowMin ?? 30,
      deleteAnalyticsWithActivity: settings?.deleteAnalyticsWithActivity ?? true,
    },
  };
}

/**
 * Honors UserSettings.deleteAnalyticsWithActivity when clearing user activity logs.
 */
export async function handleActivityDeletionAnalytics(userId: string, mode: 'demo' | 'all') {
  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  const shouldDeleteAnalytics = settings?.deleteAnalyticsWithActivity ?? true;

  if (!shouldDeleteAnalytics) {
    return {
      analyticsDeleted: false,
      retainedPolicy: 'PRESERVED_PER_USER_PREFERENCE',
    };
  }

  if (mode === 'all') {
    await prisma.$transaction([
      prisma.personalizedInsight.deleteMany({ where: { userId } }),
      prisma.algorithmFeedbackRecord.deleteMany({ where: { userId } }),
      prisma.dailyInterventionSummary.deleteMany({ where: { userId } }),
      prisma.weeklyInterventionSummary.deleteMany({ where: { userId } }),
      prisma.monthlyInterventionSummary.deleteMany({ where: { userId } }),
      prisma.strategyPerformance.deleteMany({ where: { userId } }),
      prisma.quotationPerformance.deleteMany({ where: { userId } }),
      prisma.interventionMetric.deleteMany({ where: { userId } }),
      prisma.focusSessionOutcome.deleteMany({ where: { userId } }),
      prisma.interventionOutcome.deleteMany({ where: { userId } }),
      prisma.interventionResult.deleteMany({ where: { userId } }),
      prisma.interventionEvent.deleteMany({ where: { userId } }),
    ]);

    await emitUserSyncEvent({
      userId,
      eventType: 'analytics:updated',
      entityType: 'InterventionMetric',
      payload: { cleared: true },
    });

    return {
      analyticsDeleted: true,
      retainedPolicy: 'DELETED_WITH_ACTIVITY',
    };
  }

  await recomputeAnalyticsForUser(userId);
  return {
    analyticsDeleted: false,
    retainedPolicy: 'RECOMPUTED_AFTER_DEMO_CLEAR',
  };
}
