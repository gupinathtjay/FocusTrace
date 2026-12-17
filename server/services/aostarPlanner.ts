import { prisma } from '../db';
import { emitUserSyncEvent } from '../sync';
import { runAOStarPlanner, type AOStarOutput } from './pythonBridge';
import { buildAlgorithmFeedback } from './effectivenessAnalytics';
import {
  computeAvailableMinutesUntilSleep,
  computeTaskMetrics,
  getLocalTimeParts,
} from '../../src/utils/calculations';

const inFlightPerUser = new Map<string, Promise<AOStarOutput>>();

export interface TaskRowForAOStar {
  id: string;
  title: string;
  description: string | null;
  category: string;
  taskNature: string;
  priority: string;
  status: string;
  estimatedMinutes: number;
  completedMinutes: number;
  deadline: Date | null;
  scheduledDate: string;
  prerequisiteTaskId: string | null;
}

export function buildAOStarTaskPayload(
  tasks: TaskRowForAOStar[],
  timezone: string,
  dateKey: string,
  now: Date = new Date()
) {
  return tasks.map((t) => {
    const est = Math.max(0, Number(t.estimatedMinutes) || 0);
    const done = Math.max(0, Number(t.completedMinutes) || 0);
    const rem = Math.max(0, est - done);

    let deadlineMin: number | null = null;
    let minutesUntilDeadline: number | null = null;
    let isOverdue = false;

    if (t.deadline) {
      const dlDate = new Date(t.deadline);
      if (!Number.isNaN(dlDate.getTime())) {
        const dlParts = getLocalTimeParts(timezone, dlDate);
        deadlineMin =
          dlParts.dateKey < dateKey
            ? 0
            : dlParts.dateKey > dateKey
            ? 1440
            : dlParts.minutesFromMidnight;
        minutesUntilDeadline = Math.round((dlDate.getTime() - now.getTime()) / 60000);
        if (minutesUntilDeadline < 0 && t.status !== 'COMPLETED' && t.taskNature !== 'OPTIONAL') {
          isOverdue = true;
        }
      }
    }

    return {
      id: t.id,
      title: t.title,
      description: t.description,
      category: t.category,
      taskNature: t.taskNature,
      priority: t.priority,
      status: t.status,
      estimatedMinutes: est,
      completedMinutes: done,
      remainingMinutes: rem,
      deadlineIso: t.deadline ? new Date(t.deadline).toISOString() : null,
      deadlineMin,
      minutesUntilDeadline,
      isOverdue,
      prerequisiteTaskId: t.prerequisiteTaskId,
      scheduledDate: t.scheduledDate,
    };
  });
}

export interface RecomputeAOStarOptions {
  strictnessLevel?: number;
  overrideHour24?: number;
  emitSync?: boolean;
  includeHistoricalFeedbackRecord?: boolean;
}

async function computeAndPersistAOStar(
  userId: string,
  options: RecomputeAOStarOptions = {}
): Promise<AOStarOutput> {
  const [settings, intSettings, profile] = await Promise.all([
    prisma.userSettings.findUnique({ where: { userId } }),
    prisma.userInterventionSettings.findUnique({ where: { userId } }),
    prisma.userProfile.findUnique({ where: { userId } }),
  ]);

  const tz = settings?.timezone || 'Asia/Dhaka';
  const local = getLocalTimeParts(tz);
  const effectiveHour = options.overrideHour24 ?? local.hour;
  const avail = computeAvailableMinutesUntilSleep(
    effectiveHour * 60 + local.minute,
    settings?.sleepWindowStart || '23:30'
  );

  const [tasks, latestAstar, latestPrevAostar, websiteVisits, websiteLimits, todayActivities, todayFocusSessions] =
    await Promise.all([
      prisma.task.findMany({
        where: {
          userId,
          OR: [
            { scheduledDate: local.dateKey },
            { scheduledDate: { lt: local.dateKey }, status: { not: 'COMPLETED' } },
          ],
        },
        orderBy: [{ createdAt: 'asc' }],
      }),
      prisma.aStarPlanningResult.findFirst({
        where: { userId, dateKey: local.dateKey },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.aOStarPlanningResult.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { strictnessLevel: true },
      }),
      prisma.websiteVisit.findMany({
        where: { userId, dateKey: local.dateKey },
      }),
      prisma.websiteLimit.findMany({
        where: { userId, enabled: true },
      }),
      prisma.activityLog.findMany({
        where: { userId, dateKey: local.dateKey },
      }),
      prisma.focusSession.findMany({
        where: {
          userId,
          startedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
    ]);

  const metrics = computeTaskMetrics(tasks, avail);
  const criticalPending = tasks.filter((t) => t.status !== 'COMPLETED' && t.priority === 'CRITICAL').length;

  let distractingMin = 0;
  let socialMediaMin = 0;
  let entertainmentMin = 0;
  let productiveMin = 0;
  let topDistractingDomain: string | null = null;
  let topDistractingSec = 0;
  const domainMinutesMap = new Map<string, number>();

  for (const w of websiteVisits) {
    const mins = Math.round(w.durationSec / 60);
    domainMinutesMap.set(w.domain, (domainMinutesMap.get(w.domain) ?? 0) + mins);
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
      topDistractingDomain = w.domain;
    }
  }

  const exceededLimits: Array<{ domain: string; usedMin: number; limitMin: number }> = [];
  for (const lim of websiteLimits) {
    const usedMin = domainMinutesMap.get(lim.domain.toLowerCase()) ?? domainMinutesMap.get(lim.domain) ?? 0;
    if (usedMin >= lim.dailyLimitMin) {
      exceededLimits.push({ domain: lim.domain, usedMin, limitMin: lim.dailyLimitMin });
    }
  }

  // Reconcile logged productive time without double-counting activity logs vs task completedMinutes vs focus sessions
  const activityProductiveMin = Math.round(
    todayActivities
      .filter((a) => a.categorySlug === 'productive' || a.sourceType === 'FOCUS_SESSION')
      .reduce((s, a) => s + a.durationSec, 0) / 60
  );
  const focusSessionMin = Math.round(
    todayFocusSessions
      .filter((f) => getLocalTimeParts(tz, new Date(f.startedAt)).dateKey === local.dateKey)
      .reduce((s, f) => s + f.actualDurationSec, 0) / 60
  );
  const taskCompletedMinSum = tasks
    .filter((t) => t.scheduledDate === local.dateKey)
    .reduce((s, t) => s + Math.max(0, t.completedMinutes), 0);

  const reconciledProductiveMin = Math.max(
    activityProductiveMin,
    focusSessionMin,
    taskCompletedMinSum
  );
  const hasActivityTelemetry =
    todayActivities.length > 0 || focusSessionMin > 0 || taskCompletedMinSum > 0;

  let astarSummary: { feasible: boolean; recommendedTaskTitle: string | null; deferredCount: number } | null = null;
  if (latestAstar) {
    const alt = latestAstar.alternativeScheduleJson
      ? (JSON.parse(latestAstar.alternativeScheduleJson) as { rescheduledTomorrow?: unknown[] })
      : null;
    astarSummary = {
      feasible: latestAstar.feasible,
      recommendedTaskTitle: latestAstar.recommendedTaskTitle,
      deferredCount: Array.isArray(alt?.rescheduledTomorrow) ? alt.rescheduledTomorrow.length : 0,
    };
  }

  const pastInterventionsCount = await prisma.interventionEvent.count({
    where: { userId, triggeredAt: { gte: new Date(Date.now() - 86400000) } },
  });
  const pastResults = await prisma.interventionResult.findMany({
    where: { userId },
    orderBy: { recordedAt: 'desc' },
    take: 20,
  });
  const accepted = pastResults.filter((r) =>
    ['COMPLETE_TASK', 'START_FOCUS', 'TEMP_BLOCK'].includes(r.actionTaken)
  ).length;

  const strictnessLevel =
    options.strictnessLevel ??
    latestPrevAostar?.strictnessLevel ??
    intSettings?.strictnessLevel ??
    2;

  const feedbackBundle = await buildAlgorithmFeedback(
    userId,
    options.includeHistoricalFeedbackRecord ?? false
  );

  const result = await runAOStarPlanner({
    strictnessLevel,
    pendingTaskCount: metrics.pendingTasks,
    mandatoryPending: metrics.mandatoryPending,
    criticalPending,
    overdueCount: metrics.overdueTasks,
    closestDeadlineMin: metrics.closestDeadlineTask?.minutesUntil ?? null,
    distractionFrequency: pastInterventionsCount,
    remainingWorkMin: metrics.remainingWorkMinutes,
    availableTimeMin: avail,
    historicalAcceptanceRate: pastResults.length > 0 ? accepted / pastResults.length : 0.6,
    isLateNight: effectiveHour >= 0 && effectiveHour < 5,
    tasks: buildAOStarTaskPayload(tasks, tz, local.dateKey),
    astarSummary,
    websiteSummary: {
      distractingMin,
      socialMediaMin,
      entertainmentMin,
      productiveMin,
      topDistractingDomain,
      exceededLimits,
    },
    dailyGoalTargetMin: (profile?.dailyStudyGoalM ?? 120) + (profile?.dailyWorkGoalM ?? 180),
    dailyProductiveMin: reconciledProductiveMin,
    hasActivityTelemetry,
    historicalFeedback: feedbackBundle.aostarFeedback,
  });

  await prisma.aOStarResult.create({
    data: {
      userId,
      dateKey: local.dateKey,
      selectedNodes: JSON.stringify(result.selectedActions),
      solutionGraph: JSON.stringify(result.solutionGraph),
      totalCost: result.totalCost,
      expectedBenefit: result.expectedBenefit ?? result.netUtility,
      explanation: result.explanation,
    },
  });

  await prisma.aOStarPlanningResult.create({
    data: {
      userId,
      dateKey: local.dateKey,
      strictnessLevel,
      rootNode: result.rootNode,
      selectedActions: JSON.stringify(result.selectedActions),
      solutionGraphJson: JSON.stringify(result.solutionGraph),
      resultJson: JSON.stringify(result),
      outdated: false,
      totalCost: result.totalCost,
      netUtility: result.netUtility,
      explanation: result.explanation,
    },
  });

  if (options.emitSync !== false) {
    await emitUserSyncEvent({
      userId,
      eventType: 'schedule:updated',
      entityType: 'AOStarPlanningResult',
      payload: { dateKey: local.dateKey, aostar: result },
    });
  }

  return result;
}

export async function recomputeAOStarPlanForUser(
  userId: string,
  options: RecomputeAOStarOptions = {}
): Promise<AOStarOutput> {
  const previous = inFlightPerUser.get(userId) ?? Promise.resolve(undefined as unknown as AOStarOutput);
  const next = previous
    .catch(() => undefined)
    .then(() => computeAndPersistAOStar(userId, options));
  inFlightPerUser.set(userId, next);
  try {
    return await next;
  } finally {
    if (inFlightPerUser.get(userId) === next) {
      inFlightPerUser.delete(userId);
    }
  }
}
