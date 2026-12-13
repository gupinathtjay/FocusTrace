import { prisma } from '../db';
import {
  computeAvailableMinutesUntilSleep,
  computeTaskMetrics,
  getLocalTimeParts,
  parseHHMMToMinutes,
  type TimeframeCategory,
} from '../../src/utils/calculations';
import { runAOStarPlanner, runAStarPlanner } from './pythonBridge';
import { selectContextualQuote } from './quotations';
import { emitUserSyncEvent } from '../sync';
import { buildAlgorithmFeedback, recomputeAnalyticsForUser } from './effectivenessAnalytics';

export interface InterventionAttemptInput {
  userId: string;
  appName: string;
  sourcePlatform: 'WEB' | 'WINDOWS' | 'ANDROID' | 'EXTENSION';
  deviceId?: string | null;
  eventKey?: string | null;
  overrideHour24?: number; // For deterministic timeframe acceptance testing
  launchSignature?: string;
  forceDistinctAttempt?: boolean;
}

// Per-user in-memory temporary snooze/block & debounce registry
const activeSnoozes = new Map<string, number>(); // key: `${userId}:${appLower}` -> epoch ms
const activeBlocks = new Map<string, number>(); // key: `${userId}:${appLower}` -> epoch ms
const recentLaunchDedup = new Map<string, { sig: string; at: number }>();

export function setAppSnooze(userId: string, appName: string, minutes: number) {
  activeSnoozes.set(`${userId}:${appName.toLowerCase()}`, Date.now() + minutes * 60_000);
}

export function setAppTemporaryBlock(userId: string, appName: string, minutes: number) {
  activeBlocks.set(`${userId}:${appName.toLowerCase()}`, Date.now() + minutes * 60_000);
}

export function getAppRestrictionStatus(userId: string, appName: string) {
  const key = `${userId}:${appName.toLowerCase()}`;
  const now = Date.now();
  const snoozedUntil = activeSnoozes.get(key) ?? 0;
  const blockedUntil = activeBlocks.get(key) ?? 0;
  return {
    isSnoozed: snoozedUntil > now,
    snoozedUntil: snoozedUntil > now ? new Date(snoozedUntil).toISOString() : null,
    isBlocked: blockedUntil > now,
    blockedUntil: blockedUntil > now ? new Date(blockedUntil).toISOString() : null,
  };
}

export async function processAppOpenAttempt(input: InterventionAttemptInput) {
  const { userId, appName, sourcePlatform, deviceId, eventKey } = input;
  const appLower = appName.trim().toLowerCase();

  // Cross-device idempotency check: prevent duplicate inflation when retrying offline/queued events
  if (eventKey) {
    const existingEvent = await prisma.interventionEvent.findUnique({ where: { eventKey } });
    if (existingEvent) {
      return {
        intervene: true,
        deduplicated: true,
        interventionId: existingEvent.id,
        appName: existingEvent.appName,
        sourcePlatform: existingEvent.sourcePlatform,
        strictnessLevel: existingEvent.strictnessLevel,
        timeframe: existingEvent.timeOfDay,
      };
    }
  }

  const [userSettings, intSettings] = await Promise.all([
    prisma.userSettings.findUnique({ where: { userId } }),
    prisma.userInterventionSettings.findUnique({ where: { userId } }),
  ]);

  if (userSettings?.monitoringPaused || intSettings?.enabled === false) {
    return {
      intervene: false,
      reason: 'MONITORING_OR_INTERVENTIONS_PAUSED',
    };
  }

  const timezone = userSettings?.timezone || 'Asia/Dhaka';
  const localParts = getLocalTimeParts(timezone);
  const effectiveHour =
    typeof input.overrideHour24 === 'number' && input.overrideHour24 >= 0 && input.overrideHour24 <= 23
      ? input.overrideHour24
      : localParts.hour;

  const effectiveMinutesFromMidnight =
    typeof input.overrideHour24 === 'number' ? effectiveHour * 60 : localParts.minutesFromMidnight;

  const timeframe: TimeframeCategory =
    effectiveHour >= 5 && effectiveHour < 12
      ? 'morning'
      : effectiveHour >= 12 && effectiveHour < 17
      ? 'afternoon'
      : effectiveHour >= 17 && effectiveHour < 21
      ? 'evening'
      : effectiveHour >= 21
      ? 'night'
      : 'late_night';

  const restriction = getAppRestrictionStatus(userId, appName);
  if (restriction.isBlocked) {
    return {
      intervene: true,
      blocked: true,
      blockedUntil: restriction.blockedUntil,
      reason: 'TEMPORARILY_BLOCKED',
      appName,
      currentTime: localParts.formattedTime,
      timeframe,
    };
  }

  if (restriction.isSnoozed && !input.forceDistinctAttempt) {
    return {
      intervene: false,
      reason: 'SNOOZED',
      snoozedUntil: restriction.snoozedUntil,
    };
  }

  // Prevent duplicate spam from identical OS launch event bursts within debounceWindowSec
  const debounceSec = intSettings?.debounceWindowSec ?? 15;
  if (input.launchSignature && !input.forceDistinctAttempt) {
    const prev = recentLaunchDedup.get(`${userId}:${appLower}`);
    if (prev && prev.sig === input.launchSignature && Date.now() - prev.at < debounceSec * 1000) {
      return {
        intervene: false,
        reason: 'DUPLICATE_LAUNCH_DEBOUNCED',
      };
    }
    recentLaunchDedup.set(`${userId}:${appLower}`, { sig: input.launchSignature, at: Date.now() });
  }

  // 1. Deterministic Daily Task Completion Verification
  const tasks = await prisma.task.findMany({
    where: {
      userId,
      scheduledDate: localParts.dateKey,
    },
    orderBy: [{ priority: 'asc' }, { deadline: 'asc' }],
  });

  const sleepStartStr = userSettings?.sleepWindowStart || '23:30';
  const sleepStartMin = parseHHMMToMinutes(sleepStartStr) ?? 23 * 60 + 30;
  const availableMinutes = computeAvailableMinutesUntilSleep(
    effectiveMinutesFromMidnight,
    sleepStartStr
  );

  const metrics = computeTaskMetrics(tasks, availableMinutes);

  // Stop unfinished-task warnings automatically when mandatory tasks are done
  const mandatoryOnly = intSettings?.interveneOnMandatoryOnly ?? true;
  const activePendingCount = mandatoryOnly ? metrics.mandatoryPending : metrics.pendingTasks;

  if (activePendingCount === 0) {
    return {
      intervene: false,
      reason: 'ALL_MANDATORY_TASKS_COMPLETED',
      metrics,
    };
  }

  // Record DailyTaskSnapshot
  await prisma.dailyTaskSnapshot.create({
    data: {
      userId,
      dateKey: localParts.dateKey,
      totalTasks: metrics.totalTasks,
      completedTasks: metrics.completedTasks,
      pendingTasks: metrics.pendingTasks,
      overdueTasks: metrics.overdueTasks,
      mandatoryPendingTasks: metrics.mandatoryPending,
      completionPercent: metrics.completionPercentage,
      remainingMinutes: metrics.remainingWorkMinutes,
      availableMinutes,
      feasible: metrics.feasibleInRemainingDay,
    },
  });

  // 2. Run actual Python A* Search Planner with historical feedback
  const [scheduleRow, feedbackBundle] = await Promise.all([
    prisma.dailySchedule.findUnique({
      where: { userId_dateKey: { userId, dateKey: localParts.dateKey } },
    }),
    buildAlgorithmFeedback(userId, false),
  ]);
  const fixedCommitments = scheduleRow ? JSON.parse(scheduleRow.slotsJson) : [];

  const astarInput = {
    currentTimeMin: effectiveMinutesFromMidnight,
    sleepStartMin,
    fixedCommitments: Array.isArray(fixedCommitments)
      ? fixedCommitments.filter((s: { fixed?: boolean }) => s.fixed)
      : [],
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      category: t.category,
      taskNature: t.taskNature,
      priority: t.priority,
      estimatedMinutes: t.estimatedMinutes,
      remainingMinutes: Math.max(0, t.estimatedMinutes - t.completedMinutes),
      completed: t.status === 'COMPLETED',
      status: t.status,
      prerequisiteTaskId: t.prerequisiteTaskId,
      deadlineMin: t.deadline
        ? getLocalTimeParts(timezone, new Date(t.deadline)).minutesFromMidnight
        : null,
    })),
    historicalFeedback: feedbackBundle.astarFeedback,
  };

  const astarResult = await runAStarPlanner(astarInput);

  await prisma.aStarPlanningResult.create({
    data: {
      userId,
      dateKey: localParts.dateKey,
      recommendedTaskId: astarResult.recommendedTaskId,
      recommendedTaskTitle: astarResult.recommendedTaskTitle,
      recommendedSequenceJson: JSON.stringify(astarResult.recommendedSequence),
      estimatedCompletionMin: astarResult.estimatedCompletionMin,
      availableMinutes: astarResult.availableMinutes,
      feasible: astarResult.feasible,
      deadlineWarningsJson: JSON.stringify(astarResult.deadlineWarnings),
      suggestedSessionMin: astarResult.suggestedSessionMin,
      alternativeScheduleJson: astarResult.alternativeSchedule
        ? JSON.stringify(astarResult.alternativeSchedule)
        : null,
      gCost: astarResult.gCost,
      hCost: astarResult.hCost,
      fCost: astarResult.fCost,
      nodesExpanded: astarResult.nodesExpanded,
      explanation: astarResult.explanation,
    },
  });

  // 3. Run actual Python AO* Search Strategy Planner
  const pastInterventionsCount = await prisma.interventionEvent.count({
    where: {
      userId,
      triggeredAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
  });
  const pastResults = await prisma.interventionResult.findMany({
    where: { userId },
    orderBy: { recordedAt: 'desc' },
    take: 20,
  });
  const acceptedCount = pastResults.filter((r) =>
    ['COMPLETE_TASK', 'START_FOCUS', 'TEMP_BLOCK'].includes(r.actionTaken)
  ).length;
  const acceptanceRate = pastResults.length > 0 ? acceptedCount / pastResults.length : 0.6;

  const strictnessLevel = intSettings?.strictnessLevel ?? 2;
  const aostarInput = {
    strictnessLevel,
    pendingTaskCount: metrics.pendingTasks,
    mandatoryPending: metrics.mandatoryPending,
    overdueCount: metrics.overdueTasks,
    closestDeadlineMin: metrics.closestDeadlineTask?.minutesUntil ?? null,
    distractionFrequency: pastInterventionsCount + 1,
    remainingWorkMin: metrics.remainingWorkMinutes,
    availableTimeMin: availableMinutes,
    historicalAcceptanceRate: acceptanceRate,
    isLateNight: timeframe === 'late_night',
    historicalFeedback: feedbackBundle.aostarFeedback,
  };

  const aostarResult = await runAOStarPlanner(aostarInput);

  await prisma.aOStarPlanningResult.create({
    data: {
      userId,
      dateKey: localParts.dateKey,
      strictnessLevel,
      rootNode: aostarResult.rootNode,
      selectedActions: JSON.stringify(aostarResult.selectedActions),
      solutionGraphJson: JSON.stringify(aostarResult.solutionGraph),
      totalCost: aostarResult.totalCost,
      netUtility: aostarResult.netUtility,
      explanation: aostarResult.explanation,
    },
  });

  // 4. Contextual Quotation Selection Engine
  const recommendedTask = tasks.find((t) => t.id === astarResult.recommendedTaskId) ?? tasks.find((t) => t.status !== 'COMPLETED');
  const quoteLang = intSettings?.preferredQuoteLang || userSettings?.language || 'en';

  const quote = await selectContextualQuote({
    userId,
    timeframe,
    taskCategory: recommendedTask?.category,
    taskPriority: recommendedTask?.priority,
    deadlineUrgent:
      metrics.overdueTasks > 0 ||
      (metrics.closestDeadlineTask !== null && metrics.closestDeadlineTask.minutesUntil <= 180),
    appName,
    strictnessLevel,
    language: quoteLang,
  });

  // 5. Persist InterventionEvent & Notification (Section 19.1 privacy-conscious telemetry)
  const validDeviceId =
    deviceId &&
    (await prisma.device.findFirst({ where: { id: deviceId, userId }, select: { id: true } }))
      ? deviceId
      : null;

  const interventionEvent = await prisma.interventionEvent.create({
    data: {
      userId,
      deviceId: validDeviceId,
      appName,
      sourcePlatform,
      dateKey: localParts.dateKey,
      timeOfDay: timeframe,
      hourOfDay: effectiveHour,
      pendingTaskCount: metrics.pendingTasks,
      overdueTaskCount: metrics.overdueTasks,
      mandatoryPending: metrics.mandatoryPending,
      remainingMinutes: metrics.remainingWorkMinutes,
      recommendedTaskId: recommendedTask?.id ?? null,
      recommendedTaskTitle: recommendedTask?.title ?? astarResult.recommendedTaskTitle,
      recommendedTaskPriority: recommendedTask?.priority ?? null,
      recommendedTaskCategory: recommendedTask?.category ?? null,
      quoteId: quote?.id ?? null,
      quoteCategory: quote?.categorySlug ?? null,
      quoteText: quote?.text ?? null,
      aostarStrategy: aostarResult.chosenStrategy,
      astarAction: astarResult.recommendedTaskTitle ? `Start: ${astarResult.recommendedTaskTitle}` : null,
      aostarActionsJson: JSON.stringify(aostarResult.selectedActions),
      strictnessLevel,
      dedupSignature: input.launchSignature ?? null,
      eventKey: eventKey ?? null,
      observationWindowMin: userSettings?.observationWindowMin ?? 30,
    },
  });

  await prisma.notification.create({
    data: {
      userId,
      type: 'INTERVENTION',
      title: `Priority Check before opening ${appName}`,
      message: `You still have ${metrics.pendingTasks} pending tasks (~${metrics.remainingWorkMinutes}m). Next: ${recommendedTask?.title || 'Review today list'}.`,
      appContext: appName,
    },
  });

  await recomputeAnalyticsForUser(userId, { emitSync: false, recordAlgorithmFeedback: false });

  const payload = {
    intervene: true,
    blocked: false,
    interventionId: interventionEvent.id,
    appName,
    sourcePlatform,
    currentTime: localParts.formattedTime,
    timezone,
    timeframe,
    strictnessLevel,
    snoozeDurationMin: intSettings?.snoozeDurationMin ?? 10,
    blockDurationMin: intSettings?.blockDurationMin ?? 25,
    allowEmergencyOverride: intSettings?.allowEmergencyOverride ?? true,
    metrics,
    recommendedTask: recommendedTask
      ? {
          id: recommendedTask.id,
          title: recommendedTask.title,
          category: recommendedTask.category,
          priority: recommendedTask.priority,
          taskNature: recommendedTask.taskNature,
          estimatedMinutes: recommendedTask.estimatedMinutes,
          remainingMinutes: Math.max(0, recommendedTask.estimatedMinutes - recommendedTask.completedMinutes),
          deadline: recommendedTask.deadline,
        }
      : null,
    quote,
    astar: astarResult,
    aostar: aostarResult,
  };

  await emitUserSyncEvent({
    userId,
    eventType: 'intervention:triggered',
    entityType: 'InterventionEvent',
    entityId: interventionEvent.id,
    payload,
  });

  await emitUserSyncEvent({
    userId,
    eventType: 'notification:created',
    entityType: 'Notification',
    payload: {
      title: `Priority Check before opening ${appName}`,
      appName,
    },
  });

  return payload;
}
