import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { issuePreviewToken, requireAuth, upsertUserFromVerifiedIdentity, verifyBearerToken } from '../auth';
import { emitUserSyncEvent } from '../sync';
import { recomputeDisciplineScoreForDate } from '../services/discipline';
import { recomputeAStarScheduleForUser } from '../services/astarScheduler';
import { clearDemoActivityForUser, seedSampleDataForUser } from '../services/demoSeed';
import {
  handleActivityDeletionAnalytics,
  recomputeAnalyticsForUser,
} from '../services/effectivenessAnalytics';
import {
  computeAvailableMinutesUntilSleep,
  computeTaskMetrics,
  getLocalTimeParts,
} from '../../src/utils/calculations';

export const coreRouter = Router();

// --- AUTH ---
coreRouter.post('/auth/session', async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Bearer token required' });
  }
  const token = authHeader.slice(7).trim();
  const identity = await verifyBearerToken(token);
  if (!identity) {
    return res.status(401).json({ error: 'Invalid Firebase or session token' });
  }
  const requestedDisplayName =
    typeof req.body?.displayName === 'string' && req.body.displayName.trim().length > 0
      ? req.body.displayName.trim().slice(0, 80)
      : undefined;
  const user = await upsertUserFromVerifiedIdentity({
    ...identity,
    name: identity.name || requestedDisplayName,
  });
  if (user.status === 'SUSPENDED') {
    return res.status(403).json({ error: 'Account suspended' });
  }
  res.json({
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      isDemoAccount: user.isDemoAccount,
      profile: user.profile,
      settings: user.settings,
      interventionSettings: user.interventionSettings,
    },
  });
});

// Preview / Automated Test Session endpoint (non-production preview convenience)
coreRouter.post('/auth/preview-session', async (req, res) => {
  if (process.env.ALLOW_PREVIEW_AUTH === 'false') {
    return res.status(403).json({ error: 'Preview authentication is disabled.' });
  }
  const schema = z.object({
    mode: z.enum(['scholar', 'admin', 'secondary']).default('scholar'),
    seedSample: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid preview session parameters' });
  }

  const preset =
    parsed.data.mode === 'admin'
      ? {
          uid: 'preview-admin-gupinath',
          email: (process.env.INITIAL_ADMIN_EMAIL || 'gupinath.eh@gmail.com').toLowerCase(),
          name: 'Gupinath (Admin Preview)',
        }
      : parsed.data.mode === 'secondary'
      ? {
          uid: 'preview-user-secondary',
          email: 'scholar.two@focustrace.local',
          name: 'Aarav Sen (Secondary Account)',
        }
      : {
          uid: 'preview-user-scholar',
          email: 'scholar.demo@focustrace.local',
          name: 'FocusTrace Scholar',
        };

  const token = issuePreviewToken(preset);
  const user = await upsertUserFromVerifiedIdentity({ ...preset, isPreview: true });

  if (parsed.data.seedSample) {
    await seedSampleDataForUser(user.id);
  }

  const fullUser = await prisma.user.findUnique({
    where: { id: user.id },
    include: { profile: true, settings: true, interventionSettings: true },
  });

  res.json({
    token,
    user: {
      id: fullUser!.id,
      email: fullUser!.email,
      role: fullUser!.role,
      status: fullUser!.status,
      isDemoAccount: fullUser!.isDemoAccount,
      profile: fullUser!.profile,
      settings: fullUser!.settings,
      interventionSettings: fullUser!.interventionSettings,
    },
  });
});

// --- USERS & PROFILE ---
coreRouter.get('/users/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    include: { profile: true, settings: true, interventionSettings: true },
  });
  res.json({ user });
});

coreRouter.patch('/users/me/profile', requireAuth, async (req, res) => {
  const schema = z.object({
    displayName: z.string().min(1).max(80).optional(),
    bio: z.string().max(300).optional(),
    careerGoal: z.string().min(1).max(160).optional(),
    dailyStudyGoalM: z.number().int().min(15).max(720).optional(),
    dailyWorkGoalM: z.number().int().min(15).max(720).optional(),
    socialLimitM: z.number().int().min(0).max(300).optional(),
    targetSleepH: z.number().min(4).max(12).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const updated = await prisma.userProfile.update({
    where: { userId: req.user!.id },
    data: parsed.data,
  });
  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'settings:updated',
    entityType: 'UserProfile',
    payload: { profile: updated },
  });
  res.json({ profile: updated });
});

// --- SETTINGS ---
coreRouter.get('/settings', requireAuth, async (req, res) => {
  const [settings, interventionSettings] = await Promise.all([
    prisma.userSettings.findUnique({ where: { userId: req.user!.id } }),
    prisma.userInterventionSettings.findUnique({ where: { userId: req.user!.id } }),
  ]);
  res.json({ settings, interventionSettings });
});

coreRouter.patch('/settings', requireAuth, async (req, res) => {
  const schema = z.object({
    timezone: z.string().min(1).max(64).optional(),
    language: z.enum(['en', 'bn']).optional(),
    monitoringPaused: z.boolean().optional(),
    consentGranted: z.boolean().optional(),
    sleepWindowStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    wakeWindowTarget: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    notifyOnReminder: z.boolean().optional(),
    notifyOnIntervention: z.boolean().optional(),
    observationWindowMin: z.number().int().min(5).max(240).optional(),
    deleteAnalyticsWithActivity: z.boolean().optional(),
    strictnessLevel: z.number().int().min(1).max(4).optional(),
    enabled: z.boolean().optional(),
    interveneOnMandatoryOnly: z.boolean().optional(),
    snoozeDurationMin: z.number().int().min(1).max(120).optional(),
    blockDurationMin: z.number().int().min(5).max(240).optional(),
    allowEmergencyOverride: z.boolean().optional(),
    distractingApps: z.array(z.string().min(1).max(60)).optional(),
    distractingWebsites: z.array(z.string().min(1).max(120)).optional(),
    preferredQuoteLang: z.enum(['en', 'bn']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const d = parsed.data;
  const userSettingsUpdate: Record<string, unknown> = {};
  if (d.timezone !== undefined) userSettingsUpdate.timezone = d.timezone;
  if (d.language !== undefined) userSettingsUpdate.language = d.language;
  if (d.monitoringPaused !== undefined) userSettingsUpdate.monitoringPaused = d.monitoringPaused;
  if (d.consentGranted !== undefined) userSettingsUpdate.consentGranted = d.consentGranted;
  if (d.sleepWindowStart !== undefined) userSettingsUpdate.sleepWindowStart = d.sleepWindowStart;
  if (d.wakeWindowTarget !== undefined) userSettingsUpdate.wakeWindowTarget = d.wakeWindowTarget;
  if (d.notifyOnReminder !== undefined) userSettingsUpdate.notifyOnReminder = d.notifyOnReminder;
  if (d.notifyOnIntervention !== undefined) userSettingsUpdate.notifyOnIntervention = d.notifyOnIntervention;
  if (d.observationWindowMin !== undefined) userSettingsUpdate.observationWindowMin = d.observationWindowMin;
  if (d.deleteAnalyticsWithActivity !== undefined) userSettingsUpdate.deleteAnalyticsWithActivity = d.deleteAnalyticsWithActivity;

  const intSettingsUpdate: Record<string, unknown> = {};
  if (d.strictnessLevel !== undefined) intSettingsUpdate.strictnessLevel = d.strictnessLevel;
  if (d.enabled !== undefined) intSettingsUpdate.enabled = d.enabled;
  if (d.interveneOnMandatoryOnly !== undefined) intSettingsUpdate.interveneOnMandatoryOnly = d.interveneOnMandatoryOnly;
  if (d.snoozeDurationMin !== undefined) intSettingsUpdate.snoozeDurationMin = d.snoozeDurationMin;
  if (d.blockDurationMin !== undefined) intSettingsUpdate.blockDurationMin = d.blockDurationMin;
  if (d.allowEmergencyOverride !== undefined) intSettingsUpdate.allowEmergencyOverride = d.allowEmergencyOverride;
  if (d.distractingApps !== undefined) intSettingsUpdate.distractingApps = JSON.stringify(d.distractingApps);
  if (d.distractingWebsites !== undefined) intSettingsUpdate.distractingWebsites = JSON.stringify(d.distractingWebsites);
  if (d.preferredQuoteLang !== undefined) intSettingsUpdate.preferredQuoteLang = d.preferredQuoteLang;

  const [settings, interventionSettings] = await Promise.all([
    Object.keys(userSettingsUpdate).length
      ? prisma.userSettings.update({ where: { userId: req.user!.id }, data: userSettingsUpdate })
      : prisma.userSettings.findUnique({ where: { userId: req.user!.id } }),
    Object.keys(intSettingsUpdate).length
      ? prisma.userInterventionSettings.update({ where: { userId: req.user!.id }, data: intSettingsUpdate })
      : prisma.userInterventionSettings.findUnique({ where: { userId: req.user!.id } }),
  ]);

  if (d.timezone !== undefined || d.sleepWindowStart !== undefined) {
    await recomputeAStarScheduleForUser(req.user!.id, { emitSync: true }).catch(() => {});
  }

  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'settings:updated',
    entityType: 'UserSettings',
    payload: { settings, interventionSettings },
  });

  res.json({ settings, interventionSettings });
});

// --- DEVICES ---
coreRouter.get('/devices', requireAuth, async (req, res) => {
  const devices = await prisma.device.findMany({
    where: { userId: req.user!.id },
    include: {
      sessions: { where: { active: true }, take: 5 },
    },
    orderBy: { lastSyncAt: 'desc' },
  });
  res.json({ devices });
});

coreRouter.post('/devices/register', requireAuth, async (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(80),
    deviceType: z.enum(['WEB', 'WINDOWS', 'ANDROID', 'CHROMIUM_EXTENSION']),
    os: z.string().min(1).max(80),
    browserOrVersion: z.string().max(80).optional(),
    permissions: z.record(z.string(), z.boolean()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const existing = await prisma.device.findFirst({
    where: {
      userId: req.user!.id,
      name: parsed.data.name,
      deviceType: parsed.data.deviceType,
    },
  });

  const device = existing
    ? await prisma.device.update({
        where: { id: existing.id },
        data: {
          os: parsed.data.os,
          browserOrVersion: parsed.data.browserOrVersion,
          status: 'CONNECTED',
          lastSyncAt: new Date(),
          ...(parsed.data.permissions ? { permissionsJson: JSON.stringify(parsed.data.permissions) } : {}),
        },
      })
    : await prisma.device.create({
        data: {
          userId: req.user!.id,
          name: parsed.data.name,
          deviceType: parsed.data.deviceType,
          os: parsed.data.os,
          browserOrVersion: parsed.data.browserOrVersion,
          status: 'CONNECTED',
          permissionsJson: JSON.stringify(parsed.data.permissions ?? {}),
          lastActivityText: 'Device registered',
        },
      });

  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'device:connected',
    entityType: 'Device',
    entityId: device.id,
    payload: { device },
  });

  res.status(201).json({ device });
});

coreRouter.patch('/devices/:id', requireAuth, async (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(80).optional(),
    monitoringEnabled: z.boolean().optional(),
    status: z.enum(['CONNECTED', 'DISCONNECTED']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const owned = await prisma.device.findFirst({ where: { id: req.params.id, userId: req.user!.id } });
  if (!owned) return res.status(404).json({ error: 'Device not found' });

  const updated = await prisma.device.update({
    where: { id: owned.id },
    data: parsed.data,
  });
  res.json({ device: updated });
});

coreRouter.delete('/devices/:id', requireAuth, async (req, res) => {
  const owned = await prisma.device.findFirst({ where: { id: req.params.id, userId: req.user!.id } });
  if (!owned) return res.status(404).json({ error: 'Device not found' });

  await prisma.device.delete({ where: { id: owned.id } });
  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'device:disconnected',
    entityType: 'Device',
    entityId: owned.id,
    payload: { deviceId: owned.id },
  });
  res.json({ deleted: true });
});

// --- TASKS ---
coreRouter.get('/tasks', requireAuth, async (req, res) => {
  const dateFilter = typeof req.query.date === 'string' ? req.query.date : undefined;
  const tasks = await prisma.task.findMany({
    where: {
      userId: req.user!.id,
      ...(dateFilter ? { scheduledDate: dateFilter } : {}),
    },
    include: { reminders: true },
    orderBy: [{ status: 'asc' }, { priority: 'asc' }, { createdAt: 'desc' }],
  });

  const settings = await prisma.userSettings.findUnique({ where: { userId: req.user!.id } });
  const tz = settings?.timezone || 'Asia/Dhaka';
  const local = getLocalTimeParts(tz);
  const avail = computeAvailableMinutesUntilSleep(
    local.minutesFromMidnight,
    settings?.sleepWindowStart || '23:30'
  );
  const todayTasks = tasks.filter((t) => t.scheduledDate === local.dateKey);
  const metrics = computeTaskMetrics(todayTasks, avail);

  res.json({ tasks, metrics, dateKey: local.dateKey });
});

coreRouter.post('/tasks', requireAuth, async (req, res) => {
  const schema = z.object({
    title: z.string().min(1).max(160),
    description: z.string().max(600).optional().nullable(),
    category: z.enum(['daily', 'study', 'programming', 'assignment', 'work']).default('study'),
    taskNature: z.enum(['MANDATORY', 'OPTIONAL', 'HABIT', 'CAREER_GOAL']).default('MANDATORY'),
    priority: z.enum(['HIGH', 'MEDIUM', 'LOW']).default('HIGH'),
    estimatedMinutes: z.number().int().min(5).max(480).default(45),
    deadline: z.string().datetime().optional().nullable(),
    scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    prerequisiteTaskId: z.string().optional().nullable(),
    sourceDevice: z.string().max(80).optional(),
    reminderMinutesBefore: z.number().int().min(5).max(1440).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const settings = await prisma.userSettings.findUnique({ where: { userId: req.user!.id } });
  const today = getLocalTimeParts(settings?.timezone || 'Asia/Dhaka').dateKey;
  const d = parsed.data;

  const task = await prisma.task.create({
    data: {
      userId: req.user!.id,
      title: d.title,
      description: d.description ?? null,
      category: d.category,
      taskNature: d.taskNature,
      priority: d.priority,
      estimatedMinutes: d.estimatedMinutes,
      deadline: d.deadline ? new Date(d.deadline) : null,
      scheduledDate: d.scheduledDate || today,
      prerequisiteTaskId: d.prerequisiteTaskId || null,
      sourceDevice: d.sourceDevice || 'Web Console',
      ...(d.deadline && d.reminderMinutesBefore
        ? {
            reminders: {
              create: {
                remindAt: new Date(new Date(d.deadline).getTime() - d.reminderMinutesBefore * 60000),
                message: `Upcoming deadline for ${d.title}`,
              },
            },
          }
        : {}),
    },
    include: { reminders: true },
  });

  await recomputeDisciplineScoreForDate(req.user!.id, task.scheduledDate);
  await recomputeAStarScheduleForUser(req.user!.id, {
    dateKey: task.scheduledDate,
    emitSync: true,
  }).catch(() => {});
  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'task:created',
    entityType: 'Task',
    entityId: task.id,
    payload: { task },
  });

  res.status(201).json({ task });
});

coreRouter.patch('/tasks/:id', requireAuth, async (req, res) => {
  const owned = await prisma.task.findFirst({ where: { id: req.params.id, userId: req.user!.id } });
  if (!owned) return res.status(404).json({ error: 'Task not found' });

  const schema = z.object({
    title: z.string().min(1).max(160).optional(),
    description: z.string().max(600).optional().nullable(),
    category: z.enum(['daily', 'study', 'programming', 'assignment', 'work']).optional(),
    taskNature: z.enum(['MANDATORY', 'OPTIONAL', 'HABIT', 'CAREER_GOAL']).optional(),
    priority: z.enum(['HIGH', 'MEDIUM', 'LOW']).optional(),
    status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED']).optional(),
    estimatedMinutes: z.number().int().min(5).max(480).optional(),
    completedMinutes: z.number().int().min(0).max(480).optional(),
    deadline: z.string().datetime().optional().nullable(),
    scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    prerequisiteTaskId: z.string().optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const d = parsed.data;
  const becomingCompleted = d.status === 'COMPLETED' && owned.status !== 'COMPLETED';
  const reopening = d.status && d.status !== 'COMPLETED' && owned.status === 'COMPLETED';
  const nextEstimated = d.estimatedMinutes ?? owned.estimatedMinutes;
  const clampedCompletedMinutes =
    d.completedMinutes !== undefined
      ? Math.min(nextEstimated, d.completedMinutes)
      : d.estimatedMinutes !== undefined && owned.completedMinutes > nextEstimated
      ? nextEstimated
      : undefined;

  const task = await prisma.task.update({
    where: { id: owned.id },
    data: {
      ...d,
      ...(clampedCompletedMinutes !== undefined ? { completedMinutes: clampedCompletedMinutes } : {}),
      ...(d.deadline !== undefined ? { deadline: d.deadline ? new Date(d.deadline) : null } : {}),
      ...(becomingCompleted
        ? { completedAt: new Date(), completedMinutes: nextEstimated }
        : reopening
        ? { completedAt: null, ...(d.completedMinutes === undefined ? { completedMinutes: 0 } : {}) }
        : {}),
    },
    include: { reminders: true },
  });

  if (d.completedMinutes !== undefined && d.completedMinutes > owned.completedMinutes) {
    await prisma.taskProgress.create({
      data: {
        userId: req.user!.id,
        taskId: task.id,
        minutesLogged: d.completedMinutes - owned.completedMinutes,
        percentComplete: Math.min(100, Math.round((d.completedMinutes / task.estimatedMinutes) * 100)),
      },
    });
  }

  await recomputeDisciplineScoreForDate(req.user!.id, task.scheduledDate);
  if (becomingCompleted || d.status === 'IN_PROGRESS' || d.completedMinutes !== undefined) {
    await recomputeAnalyticsForUser(req.user!.id, { emitSync: true, recordAlgorithmFeedback: false });
  }
  await recomputeAStarScheduleForUser(req.user!.id, {
    dateKey: task.scheduledDate,
    emitSync: true,
  }).catch(() => {});
  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: becomingCompleted ? 'task:completed' : 'task:updated',
    entityType: 'Task',
    entityId: task.id,
    payload: { task },
  });

  res.json({ task });
});

coreRouter.delete('/tasks/:id', requireAuth, async (req, res) => {
  const owned = await prisma.task.findFirst({ where: { id: req.params.id, userId: req.user!.id } });
  if (!owned) return res.status(404).json({ error: 'Task not found' });

  await prisma.task.delete({ where: { id: owned.id } });
  await recomputeDisciplineScoreForDate(req.user!.id, owned.scheduledDate);
  await recomputeAStarScheduleForUser(req.user!.id, {
    dateKey: owned.scheduledDate,
    emitSync: true,
  }).catch(() => {});
  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'task:deleted',
    entityType: 'Task',
    entityId: owned.id,
    payload: { taskId: owned.id },
  });

  res.json({ deleted: true });
});

// --- REMINDERS ---
coreRouter.get('/reminders', requireAuth, async (req, res) => {
  const reminders = await prisma.taskReminder.findMany({
    where: { task: { userId: req.user!.id } },
    include: { task: { select: { id: true, title: true, status: true, priority: true } } },
    orderBy: { remindAt: 'asc' },
  });
  res.json({ reminders });
});

// --- ACTIVITY, APPLICATIONS & WEBSITES ---
coreRouter.get('/activity', requireAuth, async (req, res) => {
  const days = Math.min(30, Math.max(1, Number(req.query.days) || 7));
  const since = new Date(Date.now() - days * 86400000);
  const logs = await prisma.activityLog.findMany({
    where: { userId: req.user!.id, startedAt: { gte: since } },
    include: { device: { select: { name: true, deviceType: true } } },
    orderBy: { startedAt: 'desc' },
    take: 250,
  });

  let totalSec = 0;
  let productiveSec = 0;
  let distractionSec = 0;
  let communicationSec = 0;
  let utilitySec = 0;

  const byDate: Record<string, { productiveMin: number; distractionMin: number; totalMin: number }> = {};
  for (const log of logs) {
    totalSec += log.durationSec;
    if (log.categorySlug === 'productive') productiveSec += log.durationSec;
    else if (log.categorySlug === 'entertainment') distractionSec += log.durationSec;
    else if (log.categorySlug === 'communication') communicationSec += log.durationSec;
    else utilitySec += log.durationSec;

    if (!byDate[log.dateKey]) {
      byDate[log.dateKey] = { productiveMin: 0, distractionMin: 0, totalMin: 0 };
    }
    byDate[log.dateKey].totalMin += Math.round(log.durationSec / 60);
    if (log.categorySlug === 'productive') byDate[log.dateKey].productiveMin += Math.round(log.durationSec / 60);
    if (log.categorySlug === 'entertainment') byDate[log.dateKey].distractionMin += Math.round(log.durationSec / 60);
  }

  res.json({
    logs,
    summary: {
      totalMinutes: Math.round(totalSec / 60),
      productiveMinutes: Math.round(productiveSec / 60),
      distractionMinutes: Math.round(distractionSec / 60),
      communicationMinutes: Math.round(communicationSec / 60),
      utilityMinutes: Math.round(utilitySec / 60),
      hasDemoRecords: logs.some((l) => l.sourceOrigin === 'DEMO'),
    },
    dailySeries: Object.entries(byDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, vals]) => ({ dateKey, ...vals })),
  });
});

coreRouter.post('/activity', requireAuth, async (req, res) => {
  const settings = await prisma.userSettings.findUnique({ where: { userId: req.user!.id } });
  if (settings?.monitoringPaused) {
    return res.status(409).json({ error: 'Activity monitoring is paused in user privacy settings.' });
  }

  const schema = z.object({
    deviceId: z.string().optional(),
    sourceType: z.enum(['APPLICATION', 'WEBSITE', 'FOCUS_SESSION', 'ROUTINE']).default('APPLICATION'),
    appOrDomain: z.string().min(1).max(120),
    categorySlug: z.enum(['productive', 'entertainment', 'communication', 'utility']).default('utility'),
    durationSec: z.number().int().min(1).max(43200),
    launchCount: z.number().int().min(1).max(500).default(1),
    sourceOrigin: z.enum(['WINDOWS_AGENT', 'ANDROID_APP', 'EXTENSION', 'WEB']).default('WEB'),
    startedAt: z.string().datetime().optional(),
    endedAt: z.string().datetime().optional(),
    dedupKey: z.string().max(160).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const d = parsed.data;
  const endDt = d.endedAt ? new Date(d.endedAt) : new Date();
  const startDt = d.startedAt ? new Date(d.startedAt) : new Date(endDt.getTime() - d.durationSec * 1000);
  const dateKey = getLocalTimeParts(settings?.timezone || 'Asia/Dhaka', endDt).dateKey;

  if (d.dedupKey) {
    const existing = await prisma.activityLog.findUnique({ where: { dedupKey: d.dedupKey } });
    if (existing) {
      return res.json({ activityLog: existing, deduplicated: true });
    }
  }

  const activityLog = await prisma.activityLog.create({
    data: {
      userId: req.user!.id,
      deviceId: d.deviceId ?? null,
      sourceType: d.sourceType,
      appOrDomain: d.appOrDomain,
      categorySlug: d.categorySlug,
      durationSec: d.durationSec,
      launchCount: d.launchCount,
      sourceOrigin: d.sourceOrigin,
      startedAt: startDt,
      endedAt: endDt,
      dateKey,
      dedupKey: d.dedupKey ?? null,
    },
  });

  // Update Application or WebsiteVisit rollups
  if (d.sourceType === 'APPLICATION') {
    const cat = await prisma.applicationCategory.findUnique({ where: { slug: d.categorySlug } });
    if (cat) {
      await prisma.application.upsert({
        where: { userId_name: { userId: req.user!.id, name: d.appOrDomain } },
        update: {
          totalMinutes: { increment: Math.round(d.durationSec / 60) },
          launchCount: { increment: d.launchCount },
          lastUsedAt: endDt,
        },
        create: {
          userId: req.user!.id,
          name: d.appOrDomain,
          categoryId: cat.id,
          categorySlug: d.categorySlug,
          isDistracting: d.categorySlug === 'entertainment',
          totalMinutes: Math.round(d.durationSec / 60),
          launchCount: d.launchCount,
          lastUsedAt: endDt,
        },
      });
    }
  } else if (d.sourceType === 'WEBSITE') {
    const wcat = await prisma.websiteCategory.findUnique({ where: { slug: d.categorySlug } });
    if (wcat) {
      await prisma.websiteVisit.create({
        data: {
          userId: req.user!.id,
          deviceId: d.deviceId ?? null,
          domain: d.appOrDomain,
          categoryId: wcat.id,
          categorySlug: d.categorySlug,
          durationSec: d.durationSec,
          visitCount: d.launchCount,
          isDistracting: d.categorySlug === 'entertainment',
          dateKey,
          dedupKey: d.dedupKey ? `web_${d.dedupKey}` : null,
        },
      });
    }
  }

  await recomputeDisciplineScoreForDate(req.user!.id, dateKey);
  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'activity:updated',
    entityType: 'ActivityLog',
    entityId: activityLog.id,
    payload: { activityLog },
  });

  res.status(201).json({ activityLog });
});

coreRouter.delete('/activity', requireAuth, async (req, res) => {
  const mode = req.query.mode === 'demo' ? 'demo' : 'all';
  if (mode === 'demo') {
    await clearDemoActivityForUser(req.user!.id);
    const analyticsPolicy = await handleActivityDeletionAnalytics(req.user!.id, 'demo');
    return res.json({ cleared: 'demo', ...analyticsPolicy });
  }
  await prisma.activityLog.deleteMany({ where: { userId: req.user!.id } });
  await prisma.websiteVisit.deleteMany({ where: { userId: req.user!.id } });
  await recomputeDisciplineScoreForDate(req.user!.id);
  const analyticsPolicy = await handleActivityDeletionAnalytics(req.user!.id, 'all');
  res.json({ cleared: 'all', ...analyticsPolicy });
});

coreRouter.post('/activity/sample-seed', requireAuth, async (req, res) => {
  const result = await seedSampleDataForUser(req.user!.id);
  res.json(result);
});

coreRouter.get('/applications', requireAuth, async (req, res) => {
  const applications = await prisma.application.findMany({
    where: { userId: req.user!.id },
    orderBy: { totalMinutes: 'desc' },
  });
  res.json({ applications });
});

coreRouter.post('/applications', requireAuth, async (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(80),
    categorySlug: z.enum(['productive', 'entertainment', 'communication', 'utility']),
    isDistracting: z.boolean().default(false),
    dailyLimitMin: z.number().int().min(5).max(720).optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const cat = await prisma.applicationCategory.findUnique({ where: { slug: parsed.data.categorySlug } });
  if (!cat) return res.status(400).json({ error: 'Unknown category' });

  const app = await prisma.application.upsert({
    where: { userId_name: { userId: req.user!.id, name: parsed.data.name } },
    update: {
      categoryId: cat.id,
      categorySlug: parsed.data.categorySlug,
      isDistracting: parsed.data.isDistracting,
      dailyLimitMin: parsed.data.dailyLimitMin ?? null,
    },
    create: {
      userId: req.user!.id,
      name: parsed.data.name,
      categoryId: cat.id,
      categorySlug: parsed.data.categorySlug,
      isDistracting: parsed.data.isDistracting,
      dailyLimitMin: parsed.data.dailyLimitMin ?? null,
    },
  });
  res.status(201).json({ application: app });
});

coreRouter.patch('/applications/:id', requireAuth, async (req, res) => {
  const owned = await prisma.application.findFirst({ where: { id: req.params.id, userId: req.user!.id } });
  if (!owned) return res.status(404).json({ error: 'Application not found' });

  const schema = z.object({
    categorySlug: z.enum(['productive', 'entertainment', 'communication', 'utility']).optional(),
    isDistracting: z.boolean().optional(),
    dailyLimitMin: z.number().int().min(5).max(720).optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  let categoryId = owned.categoryId;
  if (parsed.data.categorySlug) {
    const cat = await prisma.applicationCategory.findUnique({ where: { slug: parsed.data.categorySlug } });
    if (cat) categoryId = cat.id;
  }

  const updated = await prisma.application.update({
    where: { id: owned.id },
    data: {
      ...parsed.data,
      categoryId,
    },
  });
  res.json({ application: updated });
});

coreRouter.delete('/applications/:id', requireAuth, async (req, res) => {
  const owned = await prisma.application.findFirst({ where: { id: req.params.id, userId: req.user!.id } });
  if (!owned) return res.status(404).json({ error: 'Application not found' });
  await prisma.application.delete({ where: { id: owned.id } });
  res.json({ deleted: true });
});

coreRouter.get('/websites', requireAuth, async (req, res) => {
  const visits = await prisma.websiteVisit.findMany({
    where: { userId: req.user!.id },
    orderBy: { visitedAt: 'desc' },
    take: 200,
  });

  // Aggregate by domain
  const domainMap = new Map<
    string,
    { domain: string; categorySlug: string; totalSec: number; visits: number; isDistracting: boolean }
  >();
  for (const v of visits) {
    const prev = domainMap.get(v.domain);
    if (prev) {
      prev.totalSec += v.durationSec;
      prev.visits += v.visitCount;
    } else {
      domainMap.set(v.domain, {
        domain: v.domain,
        categorySlug: v.categorySlug,
        totalSec: v.durationSec,
        visits: v.visitCount,
        isDistracting: v.isDistracting,
      });
    }
  }

  res.json({
    websites: Array.from(domainMap.values()).sort((a, b) => b.totalSec - a.totalSec),
    recentVisits: visits.slice(0, 40),
  });
});

// --- ROUTINES & SLEEP ---
coreRouter.get('/routines', requireAuth, async (req, res) => {
  const routines = await prisma.dailyRoutine.findMany({
    where: { userId: req.user!.id },
    orderBy: { dateKey: 'desc' },
    take: 30,
  });
  res.json({ routines });
});

coreRouter.post('/routines', requireAuth, async (req, res) => {
  const schema = z.object({
    dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    scheduledAlarmTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
    actualWakeTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
    snoozeCount: z.number().int().min(0).max(20).default(0),
    firstPhoneUsageDelayMin: z.number().int().min(0).max(480).optional().nullable(),
    sleepDurationMin: z.number().int().min(60).max(960).optional().nullable(),
    dataOrigin: z.enum(['MANUAL', 'AUTO_ANDROID']).default('MANUAL'),
    notes: z.string().max(300).optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const settings = await prisma.userSettings.findUnique({ where: { userId: req.user!.id } });
  const dateKey = parsed.data.dateKey || getLocalTimeParts(settings?.timezone || 'Asia/Dhaka').dateKey;

  const routine = await prisma.dailyRoutine.upsert({
    where: { userId_dateKey: { userId: req.user!.id, dateKey } },
    update: {
      scheduledAlarmTime: parsed.data.scheduledAlarmTime,
      actualWakeTime: parsed.data.actualWakeTime,
      snoozeCount: parsed.data.snoozeCount,
      firstPhoneUsageDelayMin: parsed.data.firstPhoneUsageDelayMin,
      sleepDurationMin: parsed.data.sleepDurationMin,
      dataOrigin: parsed.data.dataOrigin,
      notes: parsed.data.notes,
    },
    create: {
      userId: req.user!.id,
      dateKey,
      scheduledAlarmTime: parsed.data.scheduledAlarmTime,
      actualWakeTime: parsed.data.actualWakeTime,
      snoozeCount: parsed.data.snoozeCount,
      firstPhoneUsageDelayMin: parsed.data.firstPhoneUsageDelayMin,
      sleepDurationMin: parsed.data.sleepDurationMin,
      dataOrigin: parsed.data.dataOrigin,
      notes: parsed.data.notes,
    },
  });

  if (parsed.data.scheduledAlarmTime) {
    await prisma.alarmRecord.create({
      data: {
        userId: req.user!.id,
        dateKey,
        scheduledTime: parsed.data.scheduledAlarmTime,
        dismissedTime: parsed.data.actualWakeTime ?? null,
        snoozeCount: parsed.data.snoozeCount,
        dataOrigin: parsed.data.dataOrigin,
      },
    });
  }

  await recomputeDisciplineScoreForDate(req.user!.id, dateKey);
  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'routine:updated',
    entityType: 'DailyRoutine',
    entityId: routine.id,
    payload: { routine },
  });

  res.status(201).json({ routine });
});

// --- DISCIPLINE ---
coreRouter.get('/discipline', requireAuth, async (req, res) => {
  const current = await recomputeDisciplineScoreForDate(req.user!.id);
  const history = await prisma.disciplineScore.findMany({
    where: { userId: req.user!.id },
    orderBy: { dateKey: 'desc' },
    take: 30,
  });

  const weeklyRows = history.slice(0, 7);
  const weeklyAverage =
    weeklyRows.length > 0
      ? Math.round((weeklyRows.reduce((s, r) => s + r.disciplineScore, 0) / weeklyRows.length) * 10) / 10
      : current.disciplineScore;
  const monthlyAverage =
    history.length > 0
      ? Math.round((history.reduce((s, r) => s + r.disciplineScore, 0) / history.length) * 10) / 10
      : current.disciplineScore;

  res.json({
    today: current,
    weeklyAverage,
    monthlyAverage,
    history: history.reverse(),
  });
});

// --- SCHEDULE ---
coreRouter.get('/schedule', requireAuth, async (req, res) => {
  const settings = await prisma.userSettings.findUnique({ where: { userId: req.user!.id } });
  const dateKey =
    (typeof req.query.date === 'string' && req.query.date) ||
    getLocalTimeParts(settings?.timezone || 'Asia/Dhaka').dateKey;

  const schedule = await prisma.dailySchedule.findUnique({
    where: { userId_dateKey: { userId: req.user!.id, dateKey } },
  });
  const latestOptimized = await prisma.optimizedSchedule.findFirst({
    where: { userId: req.user!.id, dateKey },
    orderBy: { createdAt: 'desc' },
  });

  res.json({
    dateKey,
    slots: schedule ? JSON.parse(schedule.slotsJson) : [],
    latestOptimized: latestOptimized
      ? {
          ...latestOptimized,
          slots: JSON.parse(latestOptimized.slotsJson),
          conflicts: JSON.parse(latestOptimized.conflictsJson),
        }
      : null,
  });
});

coreRouter.put('/schedule', requireAuth, async (req, res) => {
  const schema = z.object({
    dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    slots: z.array(
      z.object({
        id: z.string().optional(),
        title: z.string().min(1).max(120),
        startMin: z.number().int().min(0).max(1439),
        endMin: z.number().int().min(1).max(1440),
        category: z.string().default('study'),
        fixed: z.boolean().default(true),
      })
    ),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const settings = await prisma.userSettings.findUnique({ where: { userId: req.user!.id } });
  const dateKey = parsed.data.dateKey || getLocalTimeParts(settings?.timezone || 'Asia/Dhaka').dateKey;

  const saved = await prisma.dailySchedule.upsert({
    where: { userId_dateKey: { userId: req.user!.id, dateKey } },
    update: { slotsJson: JSON.stringify(parsed.data.slots) },
    create: {
      userId: req.user!.id,
      dateKey,
      slotsJson: JSON.stringify(parsed.data.slots),
    },
  });

  const astar = await recomputeAStarScheduleForUser(req.user!.id, {
    dateKey,
    emitSync: true,
  }).catch(() => null);

  await emitUserSyncEvent({
    userId: req.user!.id,
    eventType: 'schedule:updated',
    entityType: 'DailySchedule',
    entityId: saved.id,
    payload: { dateKey, slots: parsed.data.slots, ...(astar ? { astar } : {}) },
  });

  res.json({ dateKey, slots: parsed.data.slots });
});

// --- SYNC ---
coreRouter.get('/sync/state', requireAuth, async (req, res) => {
  const recentEvents = await prisma.syncEvent.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    take: 25,
  });
  const devices = await prisma.device.findMany({
    where: { userId: req.user!.id },
    orderBy: { lastSyncAt: 'desc' },
  });
  res.json({ recentEvents, devices, serverTime: new Date().toISOString() });
});
