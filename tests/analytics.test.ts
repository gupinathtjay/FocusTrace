import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'net';
import { io as ioClient } from 'socket.io-client';
import { createFocusTraceApp } from '../server';
import { prisma } from '../server/db';
import { seedSampleDataForUser } from '../server/services/demoSeed';

let baseUrl = '';
let closeApp: (() => Promise<void>) | null = null;
let scholarUserId = '';

async function jsonFetch<T = any>(path: string, opts: RequestInit = {}): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

test('Section 19.14 Intervention Effectiveness Analytics E2E Suite (Tests 1-12)', async (t) => {
  const { httpServer, close } = await createFocusTraceApp({ skipVite: true });
  closeApp = close;
  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => {
      const addr = httpServer.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  t.after(async () => {
    if (scholarUserId) {
      await prisma.userSettings.updateMany({
        where: { userId: scholarUserId },
        data: { deleteAnalyticsWithActivity: true, observationWindowMin: 30 },
      });
      await prisma.task.deleteMany({ where: { userId: scholarUserId } });
      await prisma.activityLog.deleteMany({ where: { userId: scholarUserId } });
      await prisma.interventionEvent.deleteMany({ where: { userId: scholarUserId } });
      await seedSampleDataForUser(scholarUserId);
    }
    if (closeApp) await closeApp();
    await prisma.$disconnect();
  });

  // Setup isolated user (secondary mode so seed doesn't pollute initial metrics)
  const auth = await jsonFetch<{ token: string; user: { id: string } }>('/api/auth/preview-session', {
    method: 'POST',
    body: JSON.stringify({ mode: 'secondary', seedSample: false }),
  });
  assert.equal(auth.status, 200);
  const token = auth.data.token;
  const userId = auth.data.user.id;
  scholarUserId = userId;

  // Clean slate for deterministic verification
  await prisma.task.deleteMany({ where: { userId } });
  await prisma.interventionEvent.deleteMany({ where: { userId } });
  await prisma.focusSession.deleteMany({ where: { userId } });
  await prisma.device.deleteMany({ where: { userId } });
  await prisma.algorithmFeedbackRecord.deleteMany({ where: { userId } });
  await prisma.userSettings.update({
    where: { userId },
    data: { deleteAnalyticsWithActivity: true, observationWindowMin: 30, timezone: 'UTC' },
  });
  await prisma.userInterventionSettings.update({
    where: { userId },
    data: { strictnessLevel: 2, enabled: true, interveneOnMandatoryOnly: true },
  });

  // Create only t1 before ev1 so ev1 is guaranteed to recommend t1
  const t1 = await jsonFetch<{ task: { id: string } }>('/api/tasks', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      title: 'Kernel Scheduling Lab',
      category: 'programming',
      priority: 'MEDIUM',
      taskNature: 'MANDATORY',
      estimatedMinutes: 90,
    }),
  });
  assert.equal(t1.status, 201);

  // Register Windows & Android devices
  const winDev = await jsonFetch<{ device: { id: string } }>('/api/devices/register', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: 'Study PC', deviceType: 'WINDOWS', os: 'Windows 11' }),
  });
  const andDev = await jsonFetch<{ device: { id: string } }>('/api/devices/register', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: 'Pixel 8', deviceType: 'ANDROID', os: 'Android 15' }),
  });

  // Test 11: Before enough history (< 4 events), insights must return exact insufficient fallback and empty topEffective
  await t.test('Test 11: Insufficient data enforces minimum threshold without fabricating insights', async () => {
    const analytics = await jsonFetch<any>('/api/analytics/interventions?range=30d', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(analytics.status, 200);
    assert.equal(analytics.data.overview.focusConversionRate, null);
    assert.equal(analytics.data.quotations.topEffective.length, 0);
    assert.equal(
      analytics.data.insights[0].message,
      'Not enough historical data to generate a reliable insight yet.'
    );
  });

  // Tests 1, 2, 3, 4, 9, 10: Record multi-device interventions, idempotency, focus conversion, dismissal->completion
  await t.test('Tests 1-4, 9, 10: Event tracking, focus conversion, task completion, dismiss override, cross-device sync & eventKey dedup', async () => {
    const socket = ioClient(baseUrl, {
      path: '/socket.io',
      auth: { token },
      transports: ['websocket'],
    });
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => resolve());
      socket.on('connect_error', (err) => reject(err));
    });
    const syncEvents: string[] = [];
    socket.on('analytics:updated', () => syncEvents.push('analytics:updated'));

    try {
      // Event 1 from Windows with idempotent eventKey (A* recommends t2 initially, or t1)
      const ev1 = await jsonFetch<any>('/api/interventions/attempt', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          appName: 'YouTube',
          sourcePlatform: 'WINDOWS',
          deviceId: winDev.data.device.id,
          eventKey: 'evt-win-001',
          overrideHour24: 9,
          forceDistinctAttempt: true,
        }),
      });
      assert.equal(ev1.data.intervene, true);

      // Duplicate retry with identical eventKey must be deduplicated
      const ev1Dup = await jsonFetch<any>('/api/interventions/attempt', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          appName: 'YouTube',
          sourcePlatform: 'WINDOWS',
          deviceId: winDev.data.device.id,
          eventKey: 'evt-win-001',
          overrideHour24: 9,
          forceDistinctAttempt: true,
        }),
      });
      assert.equal(ev1Dup.data.deduplicated, true);
      assert.equal(ev1Dup.data.interventionId, ev1.data.interventionId);

      // Respond START_FOCUS and create linked FocusSession (Test 2)
      await jsonFetch(`/api/interventions/${ev1.data.interventionId}/respond`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ actionTaken: 'START_FOCUS' }),
      });
      await jsonFetch('/api/focus-sessions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          taskId: t1.data.task.id,
          interventionId: ev1.data.interventionId,
          title: 'Kernel Lab Focus',
          plannedDurationMin: 25,
        }),
      });

      // Create HIGH-priority shorter task t2 before ev2 so A* recommends t2 specifically for ev2
      const t2 = await jsonFetch<{ task: { id: string } }>('/api/tasks', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: 'SQL Index Revision',
          category: 'study',
          priority: 'HIGH',
          taskNature: 'MANDATORY',
          estimatedMinutes: 25,
        }),
      });
      assert.equal(t2.status, 201);

      // Event 2 from Android at evening (hour=19) -> DISMISS initially (Test 4)
      const ev2 = await jsonFetch<any>('/api/interventions/attempt', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          appName: 'Facebook',
          sourcePlatform: 'ANDROID',
          deviceId: andDev.data.device.id,
          eventKey: 'evt-and-002',
          overrideHour24: 19,
          forceDistinctAttempt: true,
        }),
      });
      assert.equal(ev2.data.recommendedTask?.id, t2.data.task.id);
      await jsonFetch(`/api/interventions/${ev2.data.interventionId}/respond`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ actionTaken: 'DISMISS' }),
      });

      // Verify DISMISS before task completion
      let report = await jsonFetch<any>(
        `/api/analytics/interventions?range=30d&deviceId=${andDev.data.device.id}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      assert.equal(report.data.overview.totalInterventions, 1);
      assert.equal(report.data.recentEvents[0].outcomeCategory, 'DISMISSED');

      // Now user completes t2 later -> Dismissed reminder reclassifies to TASK_COMPLETION (Test 3 & 4)
      await jsonFetch(`/api/tasks/${t2.data.task.id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: 'COMPLETED' }),
      });

      // Re-add a pending mandatory task so further interventions can trigger
      await jsonFetch('/api/tasks', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: 'Operating Systems Essay',
          category: 'study',
          priority: 'HIGH',
          taskNature: 'MANDATORY',
          estimatedMinutes: 60,
        }),
      });

      await new Promise((r) => setTimeout(r, 150));
      assert.ok(syncEvents.includes('analytics:updated'));

      report = await jsonFetch<any>('/api/analytics/interventions?range=30d', {
        headers: { Authorization: `Bearer ${token}` },
      });
      // Event count must be 2 (duplicate evt-win-001 was ignored)
      assert.equal(report.data.overview.totalInterventions, 2);
      assert.equal(report.data.overview.focusConversionRate, 50);
      assert.equal(report.data.overview.taskCompletionRate, 50);
      const ev2Record = report.data.recentEvents.find((e: any) => e.id === ev2.data.interventionId);
      assert.equal(ev2Record.outcomeCategory, 'TASK_COMPLETION');
    } finally {
      socket.disconnect();
    }
  });

  // Tests 5, 6, 7, 8: Multi-quotation comparison, timeframe analytics, strictness Level 1-4 comparison & A*/AO* feedback
  await t.test('Tests 5-8: Quotations, Timeframes, Strategy Levels 1-4 & A*/AO* Feedback Loop', async () => {
    // Switch strictness to Level 3, trigger 2 more distinct interventions (afternoon + morning) with outcomes
    await jsonFetch('/api/settings', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ strictnessLevel: 3 }),
    });

    const ev3 = await jsonFetch<any>('/api/interventions/attempt', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        appName: 'Instagram',
        sourcePlatform: 'ANDROID',
        deviceId: andDev.data.device.id,
        overrideHour24: 10,
        forceDistinctAttempt: true,
      }),
    });
    await jsonFetch(`/api/interventions/${ev3.data.interventionId}/respond`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ actionTaken: 'TEMP_BLOCK' }),
    });

    const ev4 = await jsonFetch<any>('/api/interventions/attempt', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        appName: 'TikTok',
        sourcePlatform: 'WINDOWS',
        deviceId: winDev.data.device.id,
        overrideHour24: 20,
        forceDistinctAttempt: true,
      }),
    });
    await jsonFetch(`/api/interventions/${ev4.data.interventionId}/respond`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ actionTaken: 'CONTINUE' }),
    });

    // Trigger A* and AO* planners which persist AlgorithmFeedbackRecord snapshots when n >= 3
    const [astarRes, aostarRes] = await Promise.all([
      jsonFetch<any>('/api/astar/optimize', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      }),
      jsonFetch<any>('/api/aostar/plan', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ strictnessLevel: 3 }),
      }),
    ]);
    assert.equal(astarRes.status, 200);
    assert.equal(aostarRes.status, 200);

    const analytics = await jsonFetch<any>('/api/analytics/interventions?range=30d', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(analytics.status, 200);
    assert.equal(analytics.data.overview.totalInterventions, 4);
    assert.ok(analytics.data.quotations.byCategory.length >= 1);
    assert.ok(analytics.data.timeframes.periods.some((p: any) => p.period === 'morning' && p.totalInterventions >= 2));
    assert.ok(analytics.data.strategies.levels.some((l: any) => l.strictnessLevel === 2 && l.interventionsCount >= 2));
    assert.ok(analytics.data.strategies.levels.some((l: any) => l.strictnessLevel === 3 && l.interventionsCount >= 2));
    assert.ok(analytics.data.strategies.aostarStrategies.length >= 1);
    assert.ok(analytics.data.astarEffectiveness.recentFeedbackRecords.length >= 2);
  });

  // Test 12: Activity deletion respects deleteAnalyticsWithActivity preference
  await t.test('Test 12: Deleting activity respects user analytics deletion preference', async () => {
    // 1) With deleteAnalyticsWithActivity = false -> analytics preserved
    await jsonFetch('/api/settings', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ deleteAnalyticsWithActivity: false }),
    });
    const delKeep = await jsonFetch<any>('/api/activity?mode=all', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(delKeep.data.analyticsDeleted, false);

    const afterKeep = await jsonFetch<any>('/api/analytics/interventions?range=30d', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(afterKeep.data.overview.totalInterventions, 4);

    // 2) With deleteAnalyticsWithActivity = true -> analytics removed
    await jsonFetch('/api/settings', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ deleteAnalyticsWithActivity: true }),
    });
    const delPurge = await jsonFetch<any>('/api/activity?mode=all', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(delPurge.data.analyticsDeleted, true);

    const afterPurge = await jsonFetch<any>('/api/analytics/interventions?range=30d', {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(afterPurge.data.overview.totalInterventions, 0);
  });
});
