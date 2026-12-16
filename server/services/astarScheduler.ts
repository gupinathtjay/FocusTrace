import { prisma } from '../db';
import { emitUserSyncEvent } from '../sync';
import { runAStarPlanner, type AStarOutput } from './pythonBridge';
import { buildAlgorithmFeedback } from './effectivenessAnalytics';
import { getLocalTimeParts, parseHHMMToMinutes } from '../../src/utils/calculations';

const inFlightPerUser = new Map<string, Promise<AStarOutput>>();

export interface RecomputeAStarOptions {
  dateKey?: string;
  currentTimeMin?: number;
  sleepStartMin?: number;
  allowEmergencyExtension?: boolean;
  fixedCommitments?: Array<{ title: string; startMin: number; endMin: number }>;
  emitSync?: boolean;
  includeHistoricalFeedbackRecord?: boolean;
}

const PRIORITY_SORT_RANK: Record<string, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

async function computeAndPersistAStar(
  userId: string,
  options: RecomputeAStarOptions = {}
): Promise<AStarOutput> {
  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  const tz = settings?.timezone || 'Asia/Dhaka';
  const local = getLocalTimeParts(tz);
  const dateKey = options.dateKey || local.dateKey;

  const [rawTasks, schedule, feedbackBundle] = await Promise.all([
    prisma.task.findMany({
      where: {
        userId,
        OR: [
          { scheduledDate: dateKey },
          { scheduledDate: { lt: dateKey }, status: { not: 'COMPLETED' } },
        ],
      },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.dailySchedule.findUnique({
      where: { userId_dateKey: { userId, dateKey } },
    }),
    buildAlgorithmFeedback(userId, options.includeHistoricalFeedbackRecord ?? false),
  ]);

  const tasks = [...rawTasks].sort(
    (a, b) => (PRIORITY_SORT_RANK[a.priority] ?? 9) - (PRIORITY_SORT_RANK[b.priority] ?? 9)
  );

  const savedSlots = schedule ? JSON.parse(schedule.slotsJson) : [];
  const fixedCommitments =
    options.fixedCommitments ??
    (Array.isArray(savedSlots) ? savedSlots.filter((s: { fixed?: boolean }) => s.fixed) : []);

  const sleepStartMin =
    options.sleepStartMin ?? (parseHHMMToMinutes(settings?.sleepWindowStart) ?? 23 * 60 + 30);

  const astarInput = {
    currentTimeMin: options.currentTimeMin ?? local.minutesFromMidnight,
    sleepStartMin,
    allowEmergencyExtension: options.allowEmergencyExtension ?? false,
    fixedCommitments,
    tasks: tasks.map((t) => {
      let deadlineMin: number | null = null;
      if (t.deadline) {
        const dlParts = getLocalTimeParts(tz, new Date(t.deadline));
        deadlineMin =
          dlParts.dateKey < dateKey
            ? 0
            : dlParts.dateKey > dateKey
            ? 1440
            : dlParts.minutesFromMidnight;
      }
      return {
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
        deadlineMin,
        deadlineIso: t.deadline ? new Date(t.deadline).toISOString() : null,
        preferredStartTimeMin: parseHHMMToMinutes(t.preferredStartTime),
        preferredEndTimeMin: parseHHMMToMinutes(t.preferredEndTime),
      };
    }),
    historicalFeedback: feedbackBundle.astarFeedback,
  };

  const result = await runAStarPlanner(astarInput);

  await prisma.optimizedSchedule.create({
    data: {
      userId,
      dateKey,
      totalCost: result.fCost,
      feasible: result.feasible,
      slotsJson: JSON.stringify(result.scheduledSlots),
      conflictsJson: JSON.stringify(result.conflicts),
      explanation: result.explanation,
    },
  });

  await prisma.aStarPlanningResult.create({
    data: {
      userId,
      dateKey,
      recommendedTaskId: result.recommendedTaskId,
      recommendedTaskTitle: result.recommendedTaskTitle,
      recommendedSequenceJson: JSON.stringify(result.recommendedSequence),
      estimatedCompletionMin: result.estimatedCompletionMin,
      availableMinutes: result.availableMinutes,
      feasible: result.feasible,
      deadlineWarningsJson: JSON.stringify(result.deadlineWarnings),
      suggestedSessionMin: result.suggestedSessionMin,
      alternativeScheduleJson: result.alternativeSchedule ? JSON.stringify(result.alternativeSchedule) : null,
      resultJson: JSON.stringify(result),
      outdated: false,
      gCost: result.gCost,
      hCost: result.hCost,
      fCost: result.fCost,
      nodesExpanded: result.nodesExpanded,
      explanation: result.explanation,
    },
  });

  // Mark previous AO* results outdated when A* schedule changes (skip if called internally inside AO*/intervention)
  await prisma.aOStarPlanningResult.updateMany({
    where: { userId, outdated: false },
    data: { outdated: true },
  });

  if (options.emitSync !== false) {
    await emitUserSyncEvent({
      userId,
      eventType: 'schedule:updated',
      entityType: 'OptimizedSchedule',
      payload: { dateKey, astar: result },
    });
  }

  return result;
}

export async function recomputeAStarScheduleForUser(
  userId: string,
  options: RecomputeAStarOptions = {}
): Promise<AStarOutput> {
  const previous = inFlightPerUser.get(userId) ?? Promise.resolve(undefined as unknown as AStarOutput);
  const next = previous
    .catch(() => undefined)
    .then(() => computeAndPersistAStar(userId, options));
  inFlightPerUser.set(userId, next);
  try {
    return await next;
  } finally {
    if (inFlightPerUser.get(userId) === next) {
      inFlightPerUser.delete(userId);
    }
  }
}
