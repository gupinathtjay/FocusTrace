import { Router } from 'express';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { prisma } from '../db';
import { requireAdmin, requireAuth } from '../auth';
import { emitUserSyncEvent } from '../sync';
import { runAOStarPlanner, runAStarPlanner } from '../services/pythonBridge';
import {
  getAppRestrictionStatus,
  processAppOpenAttempt,
  setAppSnooze,
  setAppTemporaryBlock,
} from '../services/interventionEngine';
import { selectContextualQuote } from '../services/quotations';
import { recomputeDisciplineScoreForDate } from '../services/discipline';
import { buildAlgorithmFeedback, recomputeAnalyticsForUser } from '../services/effectivenessAnalytics';
import {
  computeAvailableMinutesUntilSleep,
  computeTaskMetrics,
  getLocalTimeParts,
  parseHHMMToMinutes,
} from '../../src/utils/calculations';

export const aiAndAdminRouter = Router();

// --- A* SCHEDULE OPTIMIZER ---
aiAndAdminRouter.post('/astar/optimize', requireAuth, async (req, res) => {
  const schema = z.object({
    dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    currentTimeMin: z.number().int().min(0).max(1439).optional(),
    sleepStartMin: z.number().int().min(0).max(1439).optional(),
    fixedCommitments: z
      .array(
        z.object({
          title: z.string(),
          startMin: z.number().int().min(0).max(1439),
          endMin: z.number().int().min(1).max(1440),
        })
      )
      .optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const settings = await prisma.userSettings.findUnique({ where: { userId: req.user!.id } });
  const tz = settings?.timezone || 'Asia/Dhaka';
  const local = getLocalTimeParts(tz);
  const dateKey = parsed.data.dateKey || local.dateKey;

  const [tasks, schedule, feedbackBundle] = await Promise.all([
    prisma.task.findMany({ where: { userId: req.user!.id, scheduledDate: dateKey } }),
    prisma.dailySchedule.findUnique({ where: { userId_dateKey: { userId: req.user!.id, dateKey } } }),
    buildAlgorithmFeedback(req.user!.id, true),
  ]);

  const savedSlots = schedule ? JSON.parse(schedule.slotsJson) : [];
  const fixedCommitments =
    parsed.data.fixedCommitments ??
    (Array.isArray(savedSlots) ? savedSlots.filter((s: { fixed?: boolean }) => s.fixed) : []);

  const sleepStartMin =
    parsed.data.sleepStartMin ?? (parseHHMMToMinutes(settings?.sleepWindowStart) ?? 23 * 60 + 30);

  const astarInput = {
    currentTimeMin: parsed.data.currentTimeMin ?? local.minutesFromMidnight,
    sleepStartMin,
    fixedCommitments,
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
      deadlineMin: t.deadline ? getLocalTimeParts(tz, new Date(t.deadline)).minutesFromMidnight : null,
    })),
    historicalFeedback: feedbackBundle.astarFeedback,
  };

  const result = await runAStarPlanner(astarInput);

  await prisma.optimizedSchedule.create({
    data: {
      userId: req.user!.id,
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
      userId: req.user!.id,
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
      gCost: result.gCost,
      hCost: result.hCost,
      fCost: result.fCost,
      nodesExpanded: result.nodesExpanded,
      explanation: result.explanation,
    },
  });

  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'schedule:updated',
    entityType: 'OptimizedSchedule',
    payload: { dateKey, astar: result },
  });

  res.json({ result });
});

aiAndAdminRouter.get('/astar/latest', requireAuth, async (req, res) => {
  const latest = await prisma.aStarPlanningResult.findFirst({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
  });
  if (!latest) return res.json({ latest: null });

  const recommendedSequence = JSON.parse(latest.recommendedSequenceJson);
  const deadlineWarnings = JSON.parse(latest.deadlineWarningsJson);
  const alternativeSchedule = latest.alternativeScheduleJson
    ? JSON.parse(latest.alternativeScheduleJson)
    : null;

  res.json({
    latest: {
      ...latest,
      algorithm: 'A_STAR',
      recommendedSequence,
      scheduledSlots: recommendedSequence,
      deferredTasks: alternativeSchedule?.rescheduledTomorrow ?? [],
      totalWorkloadMin: latest.estimatedCompletionMin,
      deadlineWarnings,
      conflicts: [],
      alternativeSchedule,
    },
  });
});

// --- AO* STRATEGY PLANNER ---
aiAndAdminRouter.post('/aostar/plan', requireAuth, async (req, res) => {
  const schema = z.object({
    strictnessLevel: z.number().int().min(1).max(4).optional(),
    overrideHour24: z.number().int().min(0).max(23).optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [settings, intSettings] = await Promise.all([
    prisma.userSettings.findUnique({ where: { userId: req.user!.id } }),
    prisma.userInterventionSettings.findUnique({ where: { userId: req.user!.id } }),
  ]);

  const tz = settings?.timezone || 'Asia/Dhaka';
  const local = getLocalTimeParts(tz);
  const effectiveHour = parsed.data.overrideHour24 ?? local.hour;
  const avail = computeAvailableMinutesUntilSleep(
    effectiveHour * 60 + local.minute,
    settings?.sleepWindowStart || '23:30'
  );

  const tasks = await prisma.task.findMany({
    where: { userId: req.user!.id, scheduledDate: local.dateKey },
  });
  const metrics = computeTaskMetrics(tasks, avail);

  const pastInterventionsCount = await prisma.interventionEvent.count({
    where: { userId: req.user!.id, triggeredAt: { gte: new Date(Date.now() - 86400000) } },
  });
  const pastResults = await prisma.interventionResult.findMany({
    where: { userId: req.user!.id },
    orderBy: { recordedAt: 'desc' },
    take: 20,
  });
  const accepted = pastResults.filter((r) =>
    ['COMPLETE_TASK', 'START_FOCUS', 'TEMP_BLOCK'].includes(r.actionTaken)
  ).length;

  const strictnessLevel = parsed.data.strictnessLevel ?? intSettings?.strictnessLevel ?? 2;
  const feedbackBundle = await buildAlgorithmFeedback(req.user!.id, true);
  const result = await runAOStarPlanner({
    strictnessLevel,
    pendingTaskCount: metrics.pendingTasks,
    mandatoryPending: metrics.mandatoryPending,
    overdueCount: metrics.overdueTasks,
    closestDeadlineMin: metrics.closestDeadlineTask?.minutesUntil ?? null,
    distractionFrequency: pastInterventionsCount,
    remainingWorkMin: metrics.remainingWorkMinutes,
    availableTimeMin: avail,
    historicalAcceptanceRate: pastResults.length > 0 ? accepted / pastResults.length : 0.6,
    isLateNight: effectiveHour >= 0 && effectiveHour < 5,
    historicalFeedback: feedbackBundle.aostarFeedback,
  });

  await prisma.aOStarResult.create({
    data: {
      userId: req.user!.id,
      dateKey: local.dateKey,
      selectedNodes: JSON.stringify(result.selectedActions),
      solutionGraph: JSON.stringify(result.solutionGraph),
      totalCost: result.totalCost,
      expectedBenefit: result.netUtility,
      explanation: result.explanation,
    },
  });

  await prisma.aOStarPlanningResult.create({
    data: {
      userId: req.user!.id,
      dateKey: local.dateKey,
      strictnessLevel,
      rootNode: result.rootNode,
      selectedActions: JSON.stringify(result.selectedActions),
      solutionGraphJson: JSON.stringify(result.solutionGraph),
      totalCost: result.totalCost,
      netUtility: result.netUtility,
      explanation: result.explanation,
    },
  });

  res.json({ result });
});

aiAndAdminRouter.get('/aostar/latest', requireAuth, async (req, res) => {
  const latest = await prisma.aOStarPlanningResult.findFirst({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
  });
  if (!latest) return res.json({ latest: null });

  const selectedActions: string[] = JSON.parse(latest.selectedActions);
  const solutionGraph = JSON.parse(latest.solutionGraphJson);
  const actionDetails = Array.isArray(solutionGraph?.nodes)
    ? solutionGraph.nodes
        .filter((n: { actionCode?: string | null }) => Boolean(n.actionCode))
        .map((n: { actionCode: string; label: string; cost: number }) => ({
          code: n.actionCode,
          name: n.label,
          baseCost: n.cost,
          baseBenefit: 0,
        }))
    : selectedActions.map((code) => ({ code, name: `Action ${code}`, baseCost: 0, baseBenefit: 0 }));

  res.json({
    latest: {
      ...latest,
      algorithm: 'AO_STAR',
      chosenStrategy: `Strictness Level ${latest.strictnessLevel} Plan`,
      selectedActions,
      actionDetails,
      solutionGraph,
      alternatives: [],
      iterations: 1,
      solved: true,
    },
  });
});

// --- INTERVENTIONS & QUOTES ---
aiAndAdminRouter.post('/interventions/attempt', requireAuth, async (req, res) => {
  const schema = z.object({
    appName: z.string().min(1).max(80),
    sourcePlatform: z.enum(['WEB', 'WINDOWS', 'ANDROID', 'EXTENSION']).default('WEB'),
    deviceId: z.string().max(120).optional(),
    eventKey: z.string().max(180).optional(),
    overrideHour24: z.number().int().min(0).max(23).optional(),
    launchSignature: z.string().max(120).optional(),
    forceDistinctAttempt: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const result = await processAppOpenAttempt({
    userId: req.user!.id,
    ...parsed.data,
  });
  res.json(result);
});

aiAndAdminRouter.post('/interventions/:id/respond', requireAuth, async (req, res) => {
  const owned = await prisma.interventionEvent.findFirst({
    where: { id: req.params.id, userId: req.user!.id },
  });
  if (!owned) return res.status(404).json({ error: 'Intervention event not found' });

  const schema = z.object({
    actionTaken: z.enum(['COMPLETE_TASK', 'START_FOCUS', 'VIEW_TASKS', 'SNOOZE', 'DISMISS', 'CONTINUE', 'TEMP_BLOCK']),
    snoozeMinutes: z.number().int().min(1).max(120).optional(),
    blockMinutes: z.number().int().min(5).max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { actionTaken, snoozeMinutes, blockMinutes } = parsed.data;
  if (actionTaken === 'SNOOZE') {
    setAppSnooze(req.user!.id, owned.appName, snoozeMinutes ?? 10);
  } else if (actionTaken === 'TEMP_BLOCK') {
    setAppTemporaryBlock(req.user!.id, owned.appName, blockMinutes ?? 25);
  }

  let taskCompleted = false;
  if (actionTaken === 'COMPLETE_TASK' && owned.recommendedTaskId) {
    const task = await prisma.task.findFirst({
      where: { id: owned.recommendedTaskId, userId: req.user!.id },
    });
    if (task && task.status !== 'COMPLETED') {
      await prisma.task.update({
        where: { id: task.id },
        data: { status: 'COMPLETED', completedAt: new Date(), completedMinutes: task.estimatedMinutes },
      });
      taskCompleted = true;
      await recomputeDisciplineScoreForDate(req.user!.id, task.scheduledDate);
      await emitUserSyncEvent({
        userId: req.user!.id,
        eventType: 'task:completed',
        entityType: 'Task',
        entityId: task.id,
        payload: { taskId: task.id },
      });
    }
  }

  const elapsedSec = Math.max(1, Math.round((Date.now() - owned.triggeredAt.getTime()) / 1000));
  const isPositive = ['COMPLETE_TASK', 'START_FOCUS', 'TEMP_BLOCK', 'VIEW_TASKS'].includes(actionTaken);

  await prisma.interventionEvent.update({
    where: { id: owned.id },
    data: {
      startedFocusSession: owned.startedFocusSession || actionTaken === 'START_FOCUS' || actionTaken === 'TEMP_BLOCK',
      completedRecommendedTask: owned.completedRecommendedTask || taskCompleted || actionTaken === 'COMPLETE_TASK',
      continuedDistraction: actionTaken === 'CONTINUE',
      snoozedOrDismissed: actionTaken === 'SNOOZE' || actionTaken === 'DISMISS',
      ...(isPositive && owned.returnToFocusSec === null ? { returnToFocusSec: elapsedSec } : {}),
    },
  });

  const result = await prisma.interventionResult.create({
    data: {
      userId: req.user!.id,
      interventionId: owned.id,
      actionTaken,
      snoozeMinutes: snoozeMinutes ?? null,
      blockMinutes: blockMinutes ?? null,
      taskCompleted,
    },
  });

  await recomputeAnalyticsForUser(req.user!.id, { emitSync: true, recordAlgorithmFeedback: false });

  res.json({
    result,
    restrictionStatus: getAppRestrictionStatus(req.user!.id, owned.appName),
  });
});

aiAndAdminRouter.get('/interventions/history', requireAuth, async (req, res) => {
  const events = await prisma.interventionEvent.findMany({
    where: { userId: req.user!.id },
    include: { results: true },
    orderBy: { triggeredAt: 'desc' },
    take: 40,
  });
  res.json({ events });
});

aiAndAdminRouter.get('/quotes', requireAuth, async (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const timeframe = typeof req.query.timeframe === 'string' ? req.query.timeframe : undefined;
  const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Math.max(10, Number(req.query.pageSize) || 24));

  const where = {
    isActive: true,
    ...(category ? { categorySlug: category } : {}),
    ...(timeframe ? { timeframe } : {}),
    ...(search
      ? {
          OR: [{ textEn: { contains: search } }, { textBn: { contains: search } }],
        }
      : {}),
  };

  const [total, quotes, categories] = await Promise.all([
    prisma.motivationalQuote.count({ where }),
    prisma.motivationalQuote.findMany({
      where,
      include: { category: true },
      orderBy: { code: 'asc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.quoteCategory.findMany({ orderBy: { code: 'asc' } }),
  ]);

  res.json({ total, page, pageSize, quotes, categories });
});

aiAndAdminRouter.post('/quotes/custom', requireAuth, async (req, res) => {
  const schema = z.object({
    textEn: z.string().min(8).max(280),
    textBn: z.string().max(280).optional(),
    categorySlug: z.string().default('overcoming_distractions'),
    timeframe: z.enum(['morning', 'afternoon', 'evening', 'night', 'late_night']).default('afternoon'),
    intensity: z.number().int().min(1).max(4).default(2),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const cat = await prisma.quoteCategory.findUnique({ where: { slug: parsed.data.categorySlug } });
  if (!cat) return res.status(400).json({ error: 'Invalid category slug' });

  const quote = await prisma.motivationalQuote.create({
    data: {
      code: `USR-${Date.now()}`,
      textEn: parsed.data.textEn,
      textBn: parsed.data.textBn || parsed.data.textEn,
      categoryId: cat.id,
      categorySlug: cat.slug,
      timeframe: parsed.data.timeframe,
      intensity: parsed.data.intensity,
      isCustom: true,
      createdByUserId: req.user!.id,
    },
    include: { category: true },
  });
  res.status(201).json({ quote });
});

aiAndAdminRouter.post('/quotes/contextual', requireAuth, async (req, res) => {
  const settings = await prisma.userSettings.findUnique({ where: { userId: req.user!.id } });
  const local = getLocalTimeParts(settings?.timezone || 'Asia/Dhaka');
  const quote = await selectContextualQuote({
    userId: req.user!.id,
    timeframe: local.timeframe,
    taskCategory: typeof req.body?.taskCategory === 'string' ? req.body.taskCategory : undefined,
    appName: typeof req.body?.appName === 'string' ? req.body.appName : undefined,
    language: settings?.language || 'en',
  });
  res.json({ quote });
});

// --- FOCUS SESSIONS & STUDY SESSIONS ---
aiAndAdminRouter.get('/focus-sessions', requireAuth, async (req, res) => {
  const sessions = await prisma.focusSession.findMany({
    where: { userId: req.user!.id },
    include: { task: { select: { id: true, title: true, priority: true } } },
    orderBy: { startedAt: 'desc' },
    take: 40,
  });
  res.json({ sessions });
});

aiAndAdminRouter.post('/focus-sessions', requireAuth, async (req, res) => {
  const schema = z.object({
    taskId: z.string().optional().nullable(),
    interventionId: z.string().optional().nullable(),
    deviceId: z.string().optional().nullable(),
    title: z.string().min(1).max(160),
    plannedDurationMin: z.number().int().min(5).max(180).default(25),
    sourceDevice: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const session = await prisma.focusSession.create({
    data: {
      userId: req.user!.id,
      taskId: parsed.data.taskId ?? null,
      interventionId: parsed.data.interventionId ?? null,
      title: parsed.data.title,
      plannedDurationMin: parsed.data.plannedDurationMin,
      status: 'RUNNING',
      sourceDevice: parsed.data.sourceDevice || 'Web Console',
    },
    include: { task: { select: { id: true, title: true, priority: true } } },
  });

  await prisma.studySession.create({
    data: {
      userId: req.user!.id,
      taskId: parsed.data.taskId ?? null,
      title: parsed.data.title,
      targetMin: parsed.data.plannedDurationMin,
      status: 'ACTIVE',
    },
  });

  if (parsed.data.interventionId) {
    const linked = await prisma.interventionEvent.findFirst({
      where: { id: parsed.data.interventionId, userId: req.user!.id },
    });
    if (linked) {
      const delaySec = Math.max(1, Math.round((Date.now() - linked.triggeredAt.getTime()) / 1000));
      await prisma.interventionEvent.update({
        where: { id: linked.id },
        data: {
          startedFocusSession: true,
          continuedDistraction: false,
          ...(linked.returnToFocusSec === null ? { returnToFocusSec: delaySec } : {}),
        },
      });
    }
  }

  await recomputeAnalyticsForUser(req.user!.id, { emitSync: true, recordAlgorithmFeedback: false });

  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'focus:updated',
    entityType: 'FocusSession',
    entityId: session.id,
    payload: { session },
  });

  res.status(201).json({ session });
});

aiAndAdminRouter.patch('/focus-sessions/:id', requireAuth, async (req, res) => {
  const owned = await prisma.focusSession.findFirst({
    where: { id: req.params.id, userId: req.user!.id },
  });
  if (!owned) return res.status(404).json({ error: 'Focus session not found' });

  const schema = z.object({
    status: z.enum(['RUNNING', 'PAUSED', 'COMPLETED', 'ABANDONED']).optional(),
    actualDurationSec: z.number().int().min(0).max(43200).optional(),
    completeLinkedTask: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const d = parsed.data;
  const session = await prisma.focusSession.update({
    where: { id: owned.id },
    data: {
      ...(d.status ? { status: d.status } : {}),
      ...(d.actualDurationSec !== undefined ? { actualDurationSec: d.actualDurationSec } : {}),
      ...(d.status === 'PAUSED' ? { pausedAt: new Date() } : {}),
      ...(d.status === 'COMPLETED' || d.status === 'ABANDONED' ? { endedAt: new Date() } : {}),
    },
  });

  if (d.status === 'COMPLETED') {
    const minutesLogged = Math.max(1, Math.round((d.actualDurationSec ?? owned.plannedDurationMin * 60) / 60));
    const settings = await prisma.userSettings.findUnique({ where: { userId: req.user!.id } });
    const dateKey = getLocalTimeParts(settings?.timezone || 'Asia/Dhaka').dateKey;

    await prisma.activityLog.create({
      data: {
        userId: req.user!.id,
        sourceType: 'FOCUS_SESSION',
        appOrDomain: `Focus: ${owned.title}`,
        categorySlug: 'productive',
        durationSec: minutesLogged * 60,
        launchCount: 1,
        sourceOrigin: 'WEB',
        startedAt: owned.startedAt,
        endedAt: new Date(),
        dateKey,
      },
    });

    if (owned.taskId) {
      const task = await prisma.task.findUnique({ where: { id: owned.taskId } });
      if (task) {
        const newCompletedMin = Math.min(task.estimatedMinutes, task.completedMinutes + minutesLogged);
        await prisma.task.update({
          where: { id: task.id },
          data: {
            completedMinutes: newCompletedMin,
            ...(d.completeLinkedTask ? { status: 'COMPLETED', completedAt: new Date() } : {}),
          },
        });
      }
    }
    await recomputeDisciplineScoreForDate(req.user!.id, dateKey);
  }

  if (d.status === 'COMPLETED' || d.status === 'ABANDONED' || d.status === 'PAUSED') {
    await recomputeAnalyticsForUser(req.user!.id, { emitSync: true, recordAlgorithmFeedback: false });
  }

  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'focus:updated',
    entityType: 'FocusSession',
    entityId: session.id,
    payload: { session },
  });

  res.json({ session });
});

// --- NOTIFICATIONS ---
aiAndAdminRouter.get('/notifications', requireAuth, async (req, res) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  res.json({ notifications });
});

aiAndAdminRouter.patch('/notifications/:id/read', requireAuth, async (req, res) => {
  const owned = await prisma.notification.findFirst({
    where: { id: req.params.id, userId: req.user!.id },
  });
  if (!owned) return res.status(404).json({ error: 'Notification not found' });
  const updated = await prisma.notification.update({
    where: { id: owned.id },
    data: { read: true },
  });
  res.json({ notification: updated });
});

// --- REPORTS & ANALYTICS ---
aiAndAdminRouter.get('/reports', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  const tz = settings?.timezone || 'Asia/Dhaka';
  const local = getLocalTimeParts(tz);

  const [tasks, activityLogs, interventions, results, focusSessions, scores] = await Promise.all([
    prisma.task.findMany({ where: { userId } }),
    prisma.activityLog.findMany({ where: { userId } }),
    prisma.interventionEvent.findMany({ where: { userId } }),
    prisma.interventionResult.findMany({ where: { userId } }),
    prisma.focusSession.findMany({ where: { userId } }),
    prisma.disciplineScore.findMany({ where: { userId }, orderBy: { dateKey: 'desc' }, take: 30 }),
  ]);

  const todayTasks = tasks.filter((t) => t.scheduledDate === local.dateKey);
  const avail = computeAvailableMinutesUntilSleep(
    local.minutesFromMidnight,
    settings?.sleepWindowStart || '23:30'
  );
  const taskMetrics = computeTaskMetrics(todayTasks, avail);

  const productiveMin = Math.round(
    activityLogs.filter((l) => l.categorySlug === 'productive').reduce((s, l) => s + l.durationSec, 0) / 60
  );
  const distractionMin = Math.round(
    activityLogs.filter((l) => l.categorySlug === 'entertainment').reduce((s, l) => s + l.durationSec, 0) / 60
  );

  const remindersAccepted = results.filter((r) =>
    ['COMPLETE_TASK', 'START_FOCUS', 'TEMP_BLOCK'].includes(r.actionTaken)
  ).length;
  const tasksCompletedAfterReminder = results.filter((r) => r.taskCompleted).length;
  const completedFocus = focusSessions.filter((f) => f.status === 'COMPLETED').length;
  const focusCompletionRate =
    focusSessions.length > 0 ? Math.round((completedFocus / focusSessions.length) * 1000) / 10 : 0;

  res.json({
    dateKey: local.dateKey,
    taskMetrics,
    activitySummary: {
      productiveMin,
      distractionMin,
      totalRecords: activityLogs.length,
    },
    interventionAnalytics: {
      totalAttempts: interventions.length,
      remindersAccepted,
      tasksCompletedAfterReminder,
      acceptanceRate:
        interventions.length > 0 ? Math.round((remindersAccepted / interventions.length) * 1000) / 10 : 0,
    },
    focusAnalytics: {
      totalSessions: focusSessions.length,
      completedSessions: completedFocus,
      focusCompletionRate,
    },
    disciplineHistory: scores.reverse(),
  });
});

// --- PERSONALIZED PRODUCTIVITY ASSISTANT ---
aiAndAdminRouter.get('/assistant/summary', requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  const local = getLocalTimeParts(settings?.timezone || 'Asia/Dhaka');
  const discipline = await recomputeDisciplineScoreForDate(userId, local.dateKey);

  const [tasks, activity, latestAstar, latestAostar, routine] = await Promise.all([
    prisma.task.findMany({ where: { userId, scheduledDate: local.dateKey } }),
    prisma.activityLog.findMany({ where: { userId, dateKey: local.dateKey } }),
    prisma.aStarPlanningResult.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.aOStarPlanningResult.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.dailyRoutine.findUnique({ where: { userId_dateKey: { userId, dateKey: local.dateKey } } }),
  ]);

  const avail = computeAvailableMinutesUntilSleep(
    local.minutesFromMidnight,
    settings?.sleepWindowStart || '23:30'
  );
  const metrics = computeTaskMetrics(tasks, avail);

  const distractionApps = new Map<string, number>();
  for (const log of activity) {
    if (log.categorySlug === 'entertainment') {
      distractionApps.set(
        log.appOrDomain,
        (distractionApps.get(log.appOrDomain) ?? 0) + Math.round(log.durationSec / 60)
      );
    }
  }
  const topDistractions = Array.from(distractionApps.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, minutes]) => ({ name, minutes }));

  const suggestions: string[] = [];
  if (metrics.mandatoryPending > 0 && !metrics.feasibleInRemainingDay) {
    suggestions.push(
      `Remaining mandatory work (${metrics.mandatoryRemainingMinutes}m) exceeds available time before sleep (${avail}m). Run A* Schedule Optimizer to defer lower-priority tasks cleanly.`
    );
  }
  if (topDistractions.length > 0 && topDistractions[0].minutes > 20) {
    suggestions.push(
      `Top distraction today is ${topDistractions[0].name} (${topDistractions[0].minutes}m). Increase strictness to Level 3 (Strict) or enable temporary blocking during focus blocks.`
    );
  }
  if (!routine) {
    suggestions.push('No morning routine/sleep entry logged for today yet. Log sleep & wake times to activate the 40% sleep/wake components of your Discipline Score.');
  } else if (routine.snoozeCount > 1) {
    suggestions.push(`Morning routine recorded ${routine.snoozeCount} alarm snoozes; eliminating snoozes adds +${routine.snoozeCount * 10} points to Wake-up Discipline.`);
  }
  if (suggestions.length === 0) {
    suggestions.push('Strong execution today. Maintain your current A* task order and protect your scheduled sleep boundary.');
  }

  res.json({
    dateKey: local.dateKey,
    discipline,
    metrics,
    topDistractions,
    suggestions,
    latestAstar: latestAstar
      ? {
          recommendedTaskTitle: latestAstar.recommendedTaskTitle,
          feasible: latestAstar.feasible,
          explanation: latestAstar.explanation,
        }
      : null,
    latestAostar: latestAostar
      ? {
          selectedActions: JSON.parse(latestAostar.selectedActions),
          explanation: latestAostar.explanation,
        }
      : null,
  });
});

aiAndAdminRouter.post('/assistant/ask', requireAuth, async (req, res) => {
  const schema = z.object({ question: z.string().min(2).max(600) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return res.status(503).json({
      error: 'Gemini API key is not configured on the server. Deterministic analytics remain fully operational.',
    });
  }

  const userId = req.user!.id;
  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  const local = getLocalTimeParts(settings?.timezone || 'Asia/Dhaka');
  const discipline = await recomputeDisciplineScoreForDate(userId, local.dateKey);
  const tasks = await prisma.task.findMany({ where: { userId, scheduledDate: local.dateKey } });
  const avail = computeAvailableMinutesUntilSleep(
    local.minutesFromMidnight,
    settings?.sleepWindowStart || '23:30'
  );
  const metrics = computeTaskMetrics(tasks, avail);

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        `Grounded FocusTrace User Context (${local.dateKey}, ${local.formattedTime}):`,
        `Discipline Score: ${discipline.disciplineScore}/100 (P=${discipline.productivityScore}, R=${discipline.distractionControlScore}, S=${discipline.sleepConsistencyScore}, W=${discipline.wakeupDisciplineScore})`,
        `Missing data flags: ${discipline.missingDataFlags.join(', ') || 'none'}`,
        `Tasks today: total=${metrics.totalTasks}, completed=${metrics.completedTasks}, pending=${metrics.pendingTasks}, mandatoryPending=${metrics.mandatoryPending}, remainingMin=${metrics.remainingWorkMinutes}, availableUntilSleep=${avail}m`,
        `Pending task titles: ${tasks.filter((t) => t.status !== 'COMPLETED').map((t) => `${t.title} (${t.priority}, ${t.estimatedMinutes}m)`).join('; ') || 'none'}`,
        `User question: ${parsed.data.question}`,
      ].join('\n'),
      config: {
        systemInstruction:
          'You are the FocusTrace Productivity Coach. Ground every answer strictly in the provided FocusTrace metrics and never fabricate activity numbers or task counts. Keep responses concise, practical, and encouraging.',
      },
    });
    res.json({ reply: response.text || 'Unable to generate explanation.' });
  } catch (err) {
    res.status(502).json({
      error: `Gemini API call failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
    });
  }
});

// --- ADMIN PANEL (Strict Backend RBAC) ---
aiAndAdminRouter.get('/admin/overview', requireAuth, requireAdmin, async (req, res) => {
  const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  const [totalUsers, activeUsers, suspendedUsers, totalDevices, connectedDevices, totalInterventions, users, auditLogs] =
    await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { status: 'ACTIVE' } }),
      prisma.user.count({ where: { status: 'SUSPENDED' } }),
      prisma.device.count(),
      prisma.device.count({ where: { status: 'CONNECTED' } }),
      prisma.interventionEvent.count(),
      prisma.user.findMany({
        where: search
          ? {
              OR: [
                { email: { contains: search } },
                { profile: { displayName: { contains: search } } },
              ],
            }
          : undefined,
        include: {
          profile: true,
          _count: { select: { devices: true, tasks: true, activityLogs: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.adminAuditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: {
          admin: { select: { email: true } },
          target: { select: { email: true } },
        },
      }),
    ]);

  res.json({
    stats: {
      totalUsers,
      activeUsers,
      suspendedUsers,
      totalDevices,
      connectedDevices,
      totalInterventions,
      uptimeSec: Math.round(process.uptime()),
      nodeVersion: process.version,
    },
    users,
    auditLogs,
  });
});

aiAndAdminRouter.patch('/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  const schema = z.object({
    role: z.enum(['USER', 'ADMIN']).optional(),
    status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ error: 'User not found' });

  const updated = await prisma.user.update({
    where: { id: target.id },
    data: parsed.data,
    include: { profile: true },
  });

  await prisma.adminAuditLog.create({
    data: {
      adminUserId: req.user!.id,
      targetUserId: target.id,
      action: 'USER_ACCOUNT_UPDATED',
      detailsJson: JSON.stringify(parsed.data),
    },
  });

  res.json({ user: updated });
});
