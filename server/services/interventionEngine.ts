import { prisma } from '../db';
import {
  computeAvailableMinutesUntilSleep,
  computeTaskMetrics,
  getLocalTimeParts,
  parseHHMMToMinutes,
  type TimeframeCategory,
} from '../../src/utils/calculations';
import { runAOStarPlanner, runAStarPlanner } from './pythonBridge';
import { buildAOStarTaskPayload } from './aostarPlanner';
import { selectContextualQuote } from './quotations';
import { emitUserSyncEvent } from '../sync';
import { buildAlgorithmFeedback, recomputeAnalyticsForUser } from './effectivenessAnalytics';
import { normalizeDomain } from '../../src/utils/websiteCategories';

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

  // 1. Deterministic Daily Task Completion Verification & Website Limit Evaluation
  const [tasks, websiteVisits, websiteLimits, userProfile, todayActivities] = await Promise.all([
    prisma.task.findMany({
      where: {
        userId,
        scheduledDate: localParts.dateKey,
      },
      orderBy: [{ priority: 'asc' }, { deadline: 'asc' }],
    }),
    prisma.websiteVisit.findMany({
      where: { userId, dateKey: localParts.dateKey },
    }),
    prisma.websiteLimit.findMany({
      where: { userId, enabled: true },
    }),
    prisma.userProfile.findUnique({ where: { userId } }),
    prisma.activityLog.findMany({ where: { userId, dateKey: localParts.dateKey } }),
  ]);

  let distractingMin = 0;
  let socialMediaMin = 0;
  let entertainmentMin = 0;
  let productiveMin = 0;
  let topDistractingDomain: string | null = null;
  let topDistractingSec = 0;
  const domainSecMap = new Map<string, number>();

  for (const w of websiteVisits) {
    const dom = normalizeDomain(w.domain) || w.domain.toLowerCase();
    domainSecMap.set(dom, (domainSecMap.get(dom) ?? 0) + w.durationSec);
    const mins = Math.round(w.durationSec / 60);
    if (w.categorySlug === 'social_media') {
      socialMediaMin += mins;
      distractingMin += mins;
    } else if (w.categorySlug === 'entertainment') {
      entertainmentMin += mins;
      distractingMin += mins;
    } else if (w.categorySlug === 'productive' || w.categorySlug === 'productivity') {
      productiveMin += mins;
    }
    if (w.isDistracting && w.durationSec > topDistractingSec) {
      topDistractingSec = w.durationSec;
      topDistractingDomain = dom;
    }
  }

  const exceededLimits: Array<{ domain: string; usedMin: number; limitMin: number }> = [];
  for (const lim of websiteLimits) {
    const domKey = normalizeDomain(lim.domain) || lim.domain.toLowerCase();
    const usedMin = Math.round((domainSecMap.get(domKey) ?? 0) / 60);
    if (usedMin >= lim.dailyLimitMin) {
      exceededLimits.push({ domain: lim.domain, usedMin, limitMin: lim.dailyLimitMin });
    }
  }

  const candidateDomain = normalizeDomain(appName) || appLower;
  const matchedLimit = websiteLimits.find((l) => {
    const ld = (normalizeDomain(l.domain) || l.domain).toLowerCase();
    const ldBase = ld.split('.')[0];
    return ld === candidateDomain || ldBase === appLower;
  });

  const strictnessLevel = intSettings?.strictnessLevel ?? 2;
  const matchedUsedTodayMin = matchedLimit
    ? Math.round((domainSecMap.get((normalizeDomain(matchedLimit.domain) || matchedLimit.domain).toLowerCase()) ?? 0) / 60)
    : 0;

  const websiteLimitInfo = matchedLimit
    ? {
        domain: matchedLimit.domain,
        usedTodayMin: matchedUsedTodayMin,
        dailyLimitMin: matchedLimit.dailyLimitMin,
        timedAccessMin: matchedLimit.timedAccessMin,
        strictBlock: matchedLimit.strictBlock,
        exceeded: matchedUsedTodayMin >= matchedLimit.dailyLimitMin,
      }
    : null;

  if (websiteLimitInfo && websiteLimitInfo.exceeded && (websiteLimitInfo.strictBlock || strictnessLevel >= 4)) {
    return {
      intervene: true,
      blocked: true,
      blockedUntil: new Date(Date.now() + (intSettings?.blockDurationMin ?? 25) * 60_000).toISOString(),
      reason: 'WEBSITE_LIMIT_EXCEEDED',
      interventionMode: 'STRICT' as const,
      websiteLimitInfo,
      appName,
      currentTime: localParts.formattedTime,
      timeframe,
      strictnessLevel,
    };
  }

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

  if (activePendingCount === 0 && !websiteLimitInfo?.exceeded) {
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
      deadlineIso: t.deadline ? new Date(t.deadline).toISOString() : null,
      preferredStartTimeMin: parseHHMMToMinutes(t.preferredStartTime),
      preferredEndTimeMin: parseHHMMToMinutes(t.preferredEndTime),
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
      resultJson: JSON.stringify(astarResult),
      outdated: false,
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

  const criticalPending = tasks.filter((t) => t.status !== 'COMPLETED' && t.priority === 'CRITICAL').length;
  const activityProductiveMin = Math.round(
    todayActivities
      .filter((a) => a.categorySlug === 'productive' || a.sourceType === 'FOCUS_SESSION')
      .reduce((s, a) => s + a.durationSec, 0) / 60
  );
  const taskLoggedMin = tasks.reduce((s, t) => s + Math.max(0, t.completedMinutes), 0);
  const dailyProductiveMin = Math.max(activityProductiveMin, taskLoggedMin);
  const aostarInput = {
    strictnessLevel,
    pendingTaskCount: metrics.pendingTasks,
    mandatoryPending: metrics.mandatoryPending,
    criticalPending,
    overdueCount: metrics.overdueTasks,
    closestDeadlineMin: metrics.closestDeadlineTask?.minutesUntil ?? null,
    distractionFrequency: pastInterventionsCount + 1,
    remainingWorkMin: metrics.remainingWorkMinutes,
    availableTimeMin: availableMinutes,
    historicalAcceptanceRate: acceptanceRate,
    isLateNight: timeframe === 'late_night',
    tasks: buildAOStarTaskPayload(tasks, timezone, localParts.dateKey),
    astarSummary: {
      feasible: astarResult.feasible,
      recommendedTaskTitle: astarResult.recommendedTaskTitle,
      deferredCount: astarResult.deferredTasks.length,
    },
    websiteSummary: {
      distractingMin,
      socialMediaMin,
      entertainmentMin,
      productiveMin,
      topDistractingDomain,
      exceededLimits,
    },
    dailyGoalTargetMin: (userProfile?.dailyStudyGoalM ?? 120) + (userProfile?.dailyWorkGoalM ?? 180),
    dailyProductiveMin,
    hasActivityTelemetry: todayActivities.length > 0 || taskLoggedMin > 0,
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
      resultJson: JSON.stringify(aostarResult),
      outdated: false,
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

  const interventionMode: 'GENTLE' | 'FOCUS' | 'STRICT' | 'TIMED_ACCESS' =
    strictnessLevel >= 3 || websiteLimitInfo?.strictBlock
      ? 'STRICT'
      : websiteLimitInfo && !websiteLimitInfo.strictBlock
      ? 'TIMED_ACCESS'
      : strictnessLevel === 2
      ? 'FOCUS'
      : 'GENTLE';

  const payload = {
    intervene: true,
    blocked: false,
    interventionId: interventionEvent.id,
    interventionMode,
    websiteLimitInfo,
    appName,
    sourcePlatform,
    currentTime: localParts.formattedTime,
    timezone,
    timeframe,
    strictnessLevel,
    snoozeDurationMin: websiteLimitInfo?.timedAccessMin ?? intSettings?.snoozeDurationMin ?? 10,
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
