import { prisma } from '../db';
import { getLocalTimeParts } from '../../src/utils/calculations';
import { recomputeDisciplineScoreForDate } from './discipline';
import { recomputeAStarScheduleForUser } from './astarScheduler';

/**
 * Populates clearly identifiable, removable sample data ONLY when explicitly
 * requested by a user or when onboarding a brand-new preview session.
 */
export async function seedSampleDataForUser(userId: string) {
  const existingTasks = await prisma.task.count({ where: { userId } });
  if (existingTasks > 0) {
    return { alreadyPopulated: true };
  }

  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  const tz = settings?.timezone || 'Asia/Dhaka';
  const today = getLocalTimeParts(tz).dateKey;

  const now = new Date();
  const inTwoHours = new Date(now.getTime() + 120 * 60000);
  const inFiveHours = new Date(now.getTime() + 300 * 60000);

  // 1. Register initial Web Dashboard device
  const device = await prisma.device.create({
    data: {
      userId,
      name: 'Web Productivity Console',
      deviceType: 'WEB',
      os: 'Browser / Cross-Platform',
      browserOrVersion: 'FocusTrace Web 1.0',
      status: 'CONNECTED',
      monitoringEnabled: true,
      lastActivityText: 'Signed in to FocusTrace Dashboard',
    },
  });

  // 2. Sample Daily Tasks (5 tasks: 2 completed, 3 pending -> matches realistic student/dev day)
  const task1 = await prisma.task.create({
    data: {
      userId,
      title: 'Review OS Scheduling Lecture Notes',
      description: 'Summarize CPU scheduling & deadlock prevention concepts',
      category: 'study',
      taskNature: 'MANDATORY',
      priority: 'HIGH',
      status: 'COMPLETED',
      estimatedMinutes: 40,
      completedMinutes: 40,
      scheduledDate: today,
      completedAt: new Date(now.getTime() - 60 * 60000),
      sourceDevice: 'Web Productivity Console',
    },
  });

  await prisma.task.create({
    data: {
      userId,
      title: 'Solve 2 Graph Traversal Problems',
      description: 'BFS / shortest path practice set in Python',
      category: 'programming',
      taskNature: 'MANDATORY',
      priority: 'MEDIUM',
      status: 'COMPLETED',
      estimatedMinutes: 45,
      completedMinutes: 45,
      scheduledDate: today,
      completedAt: new Date(now.getTime() - 30 * 60000),
      sourceDevice: 'Web Productivity Console',
    },
  });

  await prisma.task.create({
    data: {
      userId,
      title: 'Complete COA Assignment — Pipelining Hazards',
      description: 'Finish questions 1–4 and draw timing diagrams',
      category: 'assignment',
      taskNature: 'MANDATORY',
      priority: 'HIGH',
      status: 'PENDING',
      estimatedMinutes: 60,
      completedMinutes: 0,
      deadline: inTwoHours,
      scheduledDate: today,
      prerequisiteTaskId: task1.id,
      sourceDevice: 'Web Productivity Console',
    },
  });

  await prisma.task.create({
    data: {
      userId,
      title: 'Implement REST API Integration Tests',
      description: 'Write automated verification cases for FocusTrace sync endpoints',
      category: 'programming',
      taskNature: 'MANDATORY',
      priority: 'HIGH',
      status: 'PENDING',
      estimatedMinutes: 50,
      completedMinutes: 0,
      deadline: inFiveHours,
      scheduledDate: today,
      sourceDevice: 'Web Productivity Console',
    },
  });

  await prisma.task.create({
    data: {
      userId,
      title: 'Read System Design Chapter on Caching',
      description: 'Optional career growth reading block',
      category: 'work',
      taskNature: 'CAREER_GOAL',
      priority: 'LOW',
      status: 'PENDING',
      estimatedMinutes: 35,
      completedMinutes: 0,
      scheduledDate: today,
      sourceDevice: 'Web Productivity Console',
    },
  });

  // 3. Seed default Application categorizations & sample activity marked DEMO
  const cats = await prisma.applicationCategory.findMany();
  const catBySlug = Object.fromEntries(cats.map((c) => [c.slug, c.id]));
  const webCats = await prisma.websiteCategory.findMany();
  const webCatBySlug = Object.fromEntries(webCats.map((c) => [c.slug, c.id]));

  const defaultApps = [
    { name: 'Visual Studio Code', categorySlug: 'productive', isDistracting: false, totalMinutes: 115, launchCount: 4 },
    { name: 'GitHub Desktop', categorySlug: 'productive', isDistracting: false, totalMinutes: 38, launchCount: 3 },
    { name: 'Google Docs', categorySlug: 'productive', isDistracting: false, totalMinutes: 42, launchCount: 2 },
    { name: 'Facebook', categorySlug: 'entertainment', isDistracting: true, totalMinutes: 18, launchCount: 3 },
    { name: 'Instagram', categorySlug: 'entertainment', isDistracting: true, totalMinutes: 14, launchCount: 2 },
    { name: 'YouTube', categorySlug: 'entertainment', isDistracting: true, totalMinutes: 26, launchCount: 2 },
    { name: 'WhatsApp', categorySlug: 'communication', isDistracting: false, totalMinutes: 19, launchCount: 6 },
  ];

  for (const app of defaultApps) {
    if (!catBySlug[app.categorySlug]) continue;
    await prisma.application.upsert({
      where: { userId_name: { userId, name: app.name } },
      update: {},
      create: {
        userId,
        name: app.name,
        categoryId: catBySlug[app.categorySlug],
        categorySlug: app.categorySlug,
        isDistracting: app.isDistracting,
        totalMinutes: app.totalMinutes,
        launchCount: app.launchCount,
        lastUsedAt: now,
      },
    });

    await prisma.activityLog.create({
      data: {
        userId,
        deviceId: device.id,
        sourceType: 'APPLICATION',
        appOrDomain: app.name,
        categorySlug: app.categorySlug,
        durationSec: app.totalMinutes * 60,
        launchCount: app.launchCount,
        sourceOrigin: 'DEMO',
        startedAt: new Date(now.getTime() - app.totalMinutes * 60000),
        endedAt: now,
        dateKey: today,
      },
    });
  }

  const defaultWebsites = [
    { domain: 'github.com', siteName: 'GitHub', categorySlug: 'productive', isDistracting: false, durationSec: 2700, visitCount: 8, trackingSource: 'CHROME_EXTENSION' },
    { domain: 'docs.python.org', siteName: 'Python Docs', categorySlug: 'productive', isDistracting: false, durationSec: 1800, visitCount: 5, trackingSource: 'CHROME_EXTENSION' },
    { domain: 'notion.so', siteName: 'Notion', categorySlug: 'productivity', isDistracting: false, durationSec: 1320, visitCount: 4, trackingSource: 'CHROME_EXTENSION' },
    { domain: 'youtube.com', siteName: 'YouTube', categorySlug: 'entertainment', isDistracting: true, durationSec: 1560, visitCount: 3, trackingSource: 'ANDROID_FOCUS_BROWSER' },
    { domain: 'facebook.com', siteName: 'Facebook', categorySlug: 'social_media', isDistracting: true, durationSec: 900, visitCount: 2, trackingSource: 'CHROME_EXTENSION' },
  ];

  for (const site of defaultWebsites) {
    const catId = webCatBySlug[site.categorySlug] ?? webCatBySlug.other;
    if (!catId) continue;
    await prisma.websiteVisit.create({
      data: {
        userId,
        deviceId: device.id,
        domain: site.domain,
        siteName: site.siteName,
        categoryId: catId,
        categorySlug: site.categorySlug,
        durationSec: site.durationSec,
        visitCount: site.visitCount,
        isDistracting: site.isDistracting,
        trackingSource: site.trackingSource,
        confidence: 'MEASURED',
        dateKey: today,
      },
    });
  }

  const starterLimits = [
    { domain: 'youtube.com', dailyLimitMin: 45, timedAccessMin: 15, strictBlock: false },
    { domain: 'facebook.com', dailyLimitMin: 20, timedAccessMin: 10, strictBlock: true },
    { domain: 'instagram.com', dailyLimitMin: 15, timedAccessMin: 10, strictBlock: true },
  ];

  for (const lim of starterLimits) {
    await prisma.websiteLimit.upsert({
      where: { userId_domain: { userId, domain: lim.domain } },
      update: {},
      create: {
        userId,
        domain: lim.domain,
        dailyLimitMin: lim.dailyLimitMin,
        timedAccessMin: lim.timedAccessMin,
        strictBlock: lim.strictBlock,
        enabled: true,
      },
    });
  }

  // 4. Sample Daily Routine (clearly tagged MANUAL)
  await prisma.dailyRoutine.upsert({
    where: { userId_dateKey: { userId, dateKey: today } },
    update: {},
    create: {
      userId,
      dateKey: today,
      scheduledAlarmTime: '07:00',
      actualWakeTime: '07:08',
      snoozeCount: 1,
      firstPhoneUsageDelayMin: 18,
      sleepDurationMin: 465,
      dataOrigin: 'MANUAL',
      notes: 'Sample morning routine record (editable/removable)',
    },
  });

  await recomputeDisciplineScoreForDate(userId, today);
  await recomputeAStarScheduleForUser(userId, { dateKey: today, emitSync: false }).catch(() => {});
  return { seeded: true };
}

export async function clearDemoActivityForUser(userId: string) {
  await prisma.activityLog.deleteMany({
    where: { userId, sourceOrigin: 'DEMO' },
  });
  await recomputeDisciplineScoreForDate(userId);
  return { cleared: true };
}
