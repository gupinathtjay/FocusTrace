import { prisma } from '../db';
import {
  calculateDisciplineScore,
  getLocalTimeParts,
  type DisciplineScoreOutput,
} from '../../src/utils/calculations';
import { emitUserSyncEvent } from '../sync';

export async function recomputeDisciplineScoreForDate(
  userId: string,
  dateKey?: string,
  options?: { emitSync?: boolean }
): Promise<DisciplineScoreOutput & { dateKey: string }> {
  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  const profile = await prisma.userProfile.findUnique({ where: { userId } });
  const timezone = settings?.timezone || 'Asia/Dhaka';
  const targetDateKey = dateKey || getLocalTimeParts(timezone).dateKey;

  const [tasks, activityLogs, routine] = await Promise.all([
    prisma.task.findMany({ where: { userId, scheduledDate: targetDateKey } }),
    prisma.activityLog.findMany({ where: { userId, dateKey: targetDateKey } }),
    prisma.dailyRoutine.findUnique({ where: { userId_dateKey: { userId, dateKey: targetDateKey } } }),
  ]);

  let productiveSec = 0;
  let distractionSec = 0;
  let totalSec = 0;

  for (const log of activityLogs) {
    totalSec += log.durationSec;
    if (log.categorySlug === 'productive') productiveSec += log.durationSec;
    if (log.categorySlug === 'entertainment') distractionSec += log.durationSec;
  }

  const completedTasks = tasks.filter((t) => t.status === 'COMPLETED').length;

  const computed = calculateDisciplineScore({
    productiveMinutes: Math.round(productiveSec / 60),
    distractionMinutes: Math.round(distractionSec / 60),
    totalScreenMinutes: Math.round(totalSec / 60),
    tasksCompleted: completedTasks,
    tasksTotal: tasks.length,
    sleepDurationMinutes: routine?.sleepDurationMin ?? null,
    targetSleepMinutes: Math.round((profile?.targetSleepH ?? 8) * 60),
    scheduledAlarmTime: routine?.scheduledAlarmTime ?? null,
    actualWakeTime: routine?.actualWakeTime ?? null,
    snoozeCount: routine?.snoozeCount ?? null,
    hasActivityData: activityLogs.length > 0,
    hasRoutineData: Boolean(routine),
  });

  await prisma.disciplineScore.upsert({
    where: { userId_dateKey: { userId, dateKey: targetDateKey } },
    update: {
      disciplineScore: computed.disciplineScore,
      productivityScore: computed.productivityScore,
      distractionControlScore: computed.distractionControlScore,
      sleepConsistencyScore: computed.sleepConsistencyScore,
      wakeupDisciplineScore: computed.wakeupDisciplineScore,
      missingDataFlags: JSON.stringify(computed.missingDataFlags),
      policyNote: computed.policyNote,
      calculatedAt: new Date(),
    },
    create: {
      userId,
      dateKey: targetDateKey,
      disciplineScore: computed.disciplineScore,
      productivityScore: computed.productivityScore,
      distractionControlScore: computed.distractionControlScore,
      sleepConsistencyScore: computed.sleepConsistencyScore,
      wakeupDisciplineScore: computed.wakeupDisciplineScore,
      missingDataFlags: JSON.stringify(computed.missingDataFlags),
      policyNote: computed.policyNote,
    },
  });

  if (options?.emitSync) {
    await emitUserSyncEvent({
      userId,
      eventType: 'discipline:updated',
      entityType: 'DisciplineScore',
      entityId: targetDateKey,
      payload: { dateKey: targetDateKey, ...computed },
    });
  }

  return { dateKey: targetDateKey, ...computed };
}
