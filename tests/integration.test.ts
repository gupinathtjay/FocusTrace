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

test('FocusTrace End-to-End Integration & Acceptance Suite', async (t) => {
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
      await prisma.task.deleteMany({ where: { userId: scholarUserId } });
      await prisma.activityLog.deleteMany({ where: { userId: scholarUserId } });
      await prisma.websiteVisit.deleteMany({ where: { userId: scholarUserId } });
      await prisma.userInterventionSettings.updateMany({
        where: { userId: scholarUserId },
        data: { strictnessLevel: 2 },
      });
      await seedSampleDataForUser(scholarUserId);
    }
    if (closeApp) {
      await closeApp();
    }
    await prisma.$disconnect();
  });

  // Authenticate Scholar (User A), Secondary (User B), and Admin
  const authA = await jsonFetch<{ token: string; user: { id: string; role: string } }>('/api/auth/preview-session', {
    method: 'POST',
    body: JSON.stringify({ mode: 'scholar', seedSample: false }),
  });
  assert.equal(authA.status, 200);
  const tokenA = authA.data.token;
  const userAId = authA.data.user.id;
  scholarUserId = userAId;

  // Clean existing test tasks for deterministic runs
  await prisma.task.deleteMany({ where: { userId: userAId } });
  await prisma.activityLog.deleteMany({ where: { userId: userAId } });

  const authB = await jsonFetch<{ token: string; user: { id: string } }>('/api/auth/preview-session', {
    method: 'POST',
    body: JSON.stringify({ mode: 'secondary', seedSample: false }),
  });
  const tokenB = authB.data.token;

  const authAdmin = await jsonFetch<{ token: string; user: { role: string } }>('/api/auth/preview-session', {
    method: 'POST',
    body: JSON.stringify({ mode: 'admin', seedSample: false }),
  });
  assert.equal(authAdmin.data.user.role, 'ADMIN');

  // RBAC & Isolation Tests
  await t.test('RBAC blocks non-admin from /api/admin/overview and isolates user tasks', async () => {
    const adminForbidden = await jsonFetch('/api/admin/overview', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(adminForbidden.status, 403);

    const adminAllowed = await jsonFetch('/api/admin/overview', {
      headers: { Authorization: `Bearer ${authAdmin.data.token}` },
    });
    assert.equal(adminAllowed.status, 200);

    const created = await jsonFetch<{ task: { id: string } }>('/api/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ title: 'Private Task A', estimatedMinutes: 30 }),
    });
    assert.equal(created.status, 201);

    const crossDelete = await jsonFetch(`/api/tasks/${created.data.task.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(crossDelete.status, 404);

    // Clean up
    await jsonFetch(`/api/tasks/${created.data.task.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
  });

  // Acceptance Tests 1, 2, 3, 4, 5, 6, 7, 8, 9, 10
  await t.test('Tests 1-10: Task verification, A*, AO*, contextual quotes, Socket.IO sync & completion stop', async () => {
    const createdIds: string[] = [];
    const nowPlus90 = new Date(Date.now() + 90 * 60000).toISOString();

    const specs = [
      { title: 'COA Assignment (Urgent)', category: 'assignment', priority: 'HIGH', taskNature: 'MANDATORY', estimatedMinutes: 60, deadline: nowPlus90 },
      { title: 'Database Normalization', category: 'study', priority: 'MEDIUM', taskNature: 'MANDATORY', estimatedMinutes: 45 },
      { title: 'Python Graph Code', category: 'programming', priority: 'HIGH', taskNature: 'MANDATORY', estimatedMinutes: 50 },
      { title: 'Completed Reading 1', category: 'study', priority: 'LOW', taskNature: 'MANDATORY', estimatedMinutes: 20 },
      { title: 'Completed Reading 2', category: 'daily', priority: 'LOW', taskNature: 'MANDATORY', estimatedMinutes: 20 },
    ];

    for (const s of specs) {
      const r = await jsonFetch<{ task: { id: string } }>('/api/tasks', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify(s),
      });
      assert.equal(r.status, 201);
      createdIds.push(r.data.task.id);
    }

    // Complete 2 of 5
    for (const id of createdIds.slice(3)) {
      await jsonFetch(`/api/tasks/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
    }

    // Test 6 setup: Connect Socket.IO client before triggering events
    const socket = ioClient(baseUrl, {
      path: '/socket.io',
      auth: { token: tokenA },
      transports: ['websocket'],
    });
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => resolve());
      socket.on('connect_error', (err) => reject(err));
    });

    const receivedEvents: string[] = [];
    socket.on('task:completed', () => receivedEvents.push('task:completed'));
    socket.on('intervention:triggered', () => receivedEvents.push('intervention:triggered'));

    // Test 1 & Test 4: Open Facebook in morning (hour=9) -> 3 pending tasks + morning quote
    const int1 = await jsonFetch<any>('/api/interventions/attempt', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ appName: 'Facebook', overrideHour24: 9, forceDistinctAttempt: true }),
    });
    assert.equal(int1.status, 200);
    assert.equal(int1.data.intervene, true);
    assert.equal(int1.data.metrics.pendingTasks, 3);
    assert.equal(int1.data.timeframe, 'morning');
    assert.ok(int1.data.quote?.id);

    // Test 2 & Test 10: Open Instagram -> different quote (no consecutive repeat)
    const int2 = await jsonFetch<any>('/api/interventions/attempt', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ appName: 'Instagram', overrideHour24: 14, forceDistinctAttempt: true }),
    });
    assert.equal(int2.data.intervene, true);
    assert.notEqual(int2.data.quote.id, int1.data.quote.id);

    // Test 3 & Test 5: Open YouTube at night (hour=22) -> deadline-sensitive task prioritized + night timeframe
    const int3 = await jsonFetch<any>('/api/interventions/attempt', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ appName: 'YouTube', overrideHour24: 22, forceDistinctAttempt: true }),
    });
    assert.equal(int3.data.intervene, true);
    assert.equal(int3.data.timeframe, 'night');
    assert.ok(int3.data.astar.recommendedTaskId);

    // Test 8: Strict mode -> AO* selects blocking E
    await jsonFetch('/api/settings', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ strictnessLevel: 4 }),
    });
    const aostarStrict = await jsonFetch<any>('/api/aostar/plan', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ strictnessLevel: 4, overrideHour24: 14 }),
    });
    assert.ok(aostarStrict.data.result.selectedActions.includes('E'));

    // Test 9: Overload capacity -> A* generates feasible revised schedule
    const overload = await jsonFetch<any>('/api/astar/optimize', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ currentTimeMin: 22 * 60, sleepStartMin: 23 * 60 }), // only 60m left vs 155m work
    });
    assert.equal(overload.data.result.feasible, false);
    assert.ok(overload.data.result.alternativeSchedule);

    // Test 6 & Test 7: Complete remaining 3 mandatory tasks -> Socket receives event, Facebook no longer warns
    for (const id of createdIds.slice(0, 3)) {
      await jsonFetch(`/api/tasks/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
    }
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(receivedEvents.includes('task:completed'));
    assert.ok(receivedEvents.includes('intervention:triggered'));

    const afterDone = await jsonFetch<any>('/api/interventions/attempt', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ appName: 'Facebook', forceDistinctAttempt: true }),
    });
    assert.equal(afterDone.data.intervene, false);
    assert.equal(afterDone.data.reason, 'ALL_MANDATORY_TASKS_COMPLETED');

    socket.disconnect();
  });

  await t.test('Test G: Activity ingestion deduplication prevents double counting', async () => {
    const key = `dedup-test-${Date.now()}`;
    const first = await jsonFetch<any>('/api/activity', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        sourceType: 'APPLICATION',
        appOrDomain: 'VS Code',
        categorySlug: 'productive',
        durationSec: 600,
        dedupKey: key,
      }),
    });
    assert.equal(first.status, 201);

    const dup = await jsonFetch<any>('/api/activity', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        sourceType: 'APPLICATION',
        appOrDomain: 'VS Code',
        categorySlug: 'productive',
        durationSec: 600,
        dedupKey: key,
      }),
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.data.deduplicated, true);
  });

  await t.test('Test H: Automatic dynamic A* recomputation on task create, duration edit, and delete', async () => {
    const createRes = await jsonFetch<{ task: { id: string; estimatedMinutes: number } }>('/api/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        title: 'Custom 37m Study Sprint',
        category: 'study',
        priority: 'HIGH',
        taskNature: 'MANDATORY',
        estimatedMinutes: 37,
      }),
    });
    assert.equal(createRes.status, 201);
    const taskId = createRes.data.task.id;

    // Without manually calling /api/astar/optimize, /api/astar/latest should already reflect the 37m task
    // (in recommendedSequence during daytime, or deferredTasks if current wall-clock is past sleepWindowStart)
    const latestAfterCreate = await jsonFetch<{
      latest: {
        recommendedSequence: Array<{ taskId: string; durationMin: number }>;
        deferredTasks: Array<{ taskId: string; durationMin: number }>;
        totalWorkloadMin: number;
      };
    }>('/api/astar/latest', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(latestAfterCreate.status, 200);
    assert.ok(latestAfterCreate.data.latest);
    const entryAfterCreate = [
      ...latestAfterCreate.data.latest.recommendedSequence,
      ...latestAfterCreate.data.latest.deferredTasks,
    ].find((s) => s.taskId === taskId);
    assert.ok(entryAfterCreate, 'Task should appear in A* output automatically after creation');
    assert.equal(entryAfterCreate.durationMin, 37);
    assert.equal(latestAfterCreate.data.latest.totalWorkloadMin, 37);

    // Edit task duration to 95m -> A* latest updates automatically
    const patchRes = await jsonFetch<{ task: { id: string; estimatedMinutes: number } }>(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ estimatedMinutes: 95 }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.task.estimatedMinutes, 95);

    const latestAfterEdit = await jsonFetch<{
      latest: {
        recommendedSequence: Array<{ taskId: string; durationMin: number }>;
        deferredTasks: Array<{ taskId: string; durationMin: number }>;
        totalWorkloadMin: number;
      };
    }>('/api/astar/latest', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const entryAfterEdit = [
      ...latestAfterEdit.data.latest.recommendedSequence,
      ...latestAfterEdit.data.latest.deferredTasks,
    ].find((s) => s.taskId === taskId);
    assert.ok(entryAfterEdit);
    assert.equal(entryAfterEdit.durationMin, 95);
    assert.equal(latestAfterEdit.data.latest.totalWorkloadMin, 95);

    // Delete task -> A* latest automatically removes it
    const delRes = await jsonFetch(`/api/tasks/${taskId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(delRes.status, 200);

    const latestAfterDel = await jsonFetch<{
      latest: {
        recommendedSequence: Array<{ taskId: string }>;
        deferredTasks: Array<{ taskId: string }>;
      };
    }>('/api/astar/latest', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(
      [
        ...latestAfterDel.data.latest.recommendedSequence,
        ...latestAfterDel.data.latest.deferredTasks,
      ].some((s) => s.taskId === taskId),
      false
    );
  });

  await t.test('Test I: Custom Focus Session durations (up to 480m) and pause/resume preservation', async () => {
    const startRes = await jsonFetch<{ session: { id: string; plannedDurationMin: number; status: string } }>('/api/focus-sessions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        title: 'Long 210m Architecture Block',
        plannedDurationMin: 210,
      }),
    });
    assert.equal(startRes.status, 201);
    assert.equal(startRes.data.session.plannedDurationMin, 210);
    const sid = startRes.data.session.id;

    // Pause session with accumulated 120s
    const pauseRes = await jsonFetch<{ session: { status: string; actualDurationSec: number; pausedAt: string | null } }>(`/api/focus-sessions/${sid}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'PAUSED', actualDurationSec: 120 }),
    });
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.data.session.status, 'PAUSED');
    assert.equal(pauseRes.data.session.actualDurationSec, 120);
    assert.ok(pauseRes.data.session.pausedAt);

    // Resume session -> preserves actualDurationSec=120 and clears pausedAt
    const resumeRes = await jsonFetch<{ session: { status: string; actualDurationSec: number; pausedAt: string | null } }>(`/api/focus-sessions/${sid}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'RUNNING' }),
    });
    assert.equal(resumeRes.status, 200);
    assert.equal(resumeRes.data.session.status, 'RUNNING');
    assert.equal(resumeRes.data.session.actualDurationSec, 120);
    assert.equal(resumeRes.data.session.pausedAt, null);

    // Complete session
    const completeRes = await jsonFetch<{ session: { status: string; actualDurationSec: number } }>(`/api/focus-sessions/${sid}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'COMPLETED', actualDurationSec: 180, completeLinkedTask: false }),
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.data.session.status, 'COMPLETED');
    assert.equal(completeRes.data.session.actualDurationSec, 180);
  });

  await t.test('Test J: Website sync, inline category override, range dashboard & strict limit enforcement', async () => {
    const syncRes = await jsonFetch<{ inserted: number; deduplicated: number }>('/api/websites/sync', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        visits: [
          {
            domain: 'https://www.youtube.com/watch?v=test',
            durationSec: 2400,
            visitCount: 3,
            trackingSource: 'CHROME_EXTENSION',
            confidence: 'MEASURED',
            dedupKey: `testj-yt-${Date.now()}`,
          },
          {
            domain: 'github.com',
            durationSec: 1800,
            visitCount: 4,
            trackingSource: 'ANDROID_FOCUS_BROWSER',
            confidence: 'MEASURED',
            dedupKey: `testj-gh-${Date.now()}`,
          },
        ],
      }),
    });
    assert.equal(syncRes.status, 201);
    assert.equal(syncRes.data.inserted, 2);

    // Override youtube.com -> other, then restore to entertainment
    const catRes = await jsonFetch<{ domain: string; categorySlug: string; isDistracting: boolean }>(
      '/api/websites/category',
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ domain: 'youtube.com', categorySlug: 'entertainment' }),
      }
    );
    assert.equal(catRes.status, 200);
    assert.equal(catRes.data.isDistracting, true);

    // Query weekly dashboard
    const webDash = await jsonFetch<{ dashboard: { kpis: { totalWebsiteTimeMin: number }; websites: Array<{ domain: string }> } }>(
      '/api/websites?range=weekly',
      { headers: { Authorization: `Bearer ${tokenA}` } }
    );
    assert.equal(webDash.status, 200);
    assert.ok(webDash.data.dashboard.kpis.totalWebsiteTimeMin >= 70);
    assert.ok(webDash.data.dashboard.websites.some((w) => w.domain === 'youtube.com'));

    // Create strict website limit below current 40m youtube usage -> intervention hard blocks
    const limRes = await jsonFetch<{ limit: { id: string; domain: string } }>('/api/website-limits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        domain: 'youtube.com',
        dailyLimitMin: 20,
        timedAccessMin: 10,
        strictBlock: true,
        enabled: true,
      }),
    });
    assert.equal(limRes.status, 201);

    const blockedAttempt = await jsonFetch<{ intervene: boolean; blocked: boolean; reason: string; interventionMode: string }>(
      '/api/interventions/attempt',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ appName: 'youtube.com', forceDistinctAttempt: true }),
      }
    );
    assert.equal(blockedAttempt.status, 200);
    assert.equal(blockedAttempt.data.intervene, true);
    assert.equal(blockedAttempt.data.blocked, true);
    assert.equal(blockedAttempt.data.reason, 'WEBSITE_LIMIT_EXCEEDED');
    assert.equal(blockedAttempt.data.interventionMode, 'STRICT');

    await jsonFetch(`/api/website-limits/${limRes.data.limit.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
  });

  await t.test('Test K: AO* persists structured outputs, auto-syncs with Task Manager, and recalculates across strictness levels', async () => {
    const tempTask = await jsonFetch<{ task: { id: string } }>('/api/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        title: 'Live AO* Integration Task',
        priority: 'CRITICAL',
        taskNature: 'MANDATORY',
        estimatedMinutes: 45,
      }),
    });
    assert.equal(tempTask.status, 201);
    const taskId = tempTask.data.task.id;

    // Task creation automatically updates AO* without stale outdated state
    const latestAfterCreate = await jsonFetch<{
      latest: {
        outdated: boolean;
        strategyBreakdown: unknown[];
        solutionGraph: { nodes: Array<{ id: string; taskId?: string | null; heuristic?: number }> };
      };
    }>('/api/aostar/latest', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(latestAfterCreate.status, 200);
    assert.equal(latestAfterCreate.data.latest.outdated, false);
    assert.equal(latestAfterCreate.data.latest.strategyBreakdown.length, 10);
    assert.ok(
      latestAfterCreate.data.latest.solutionGraph.nodes.some((n) => n.taskId === taskId),
      'Newly created Task Manager task must appear inside AO* solution graph automatically'
    );

    // Executing with Strictness 1 vs 4 recalculates distinct strategies & constraint pruning
    const planL1 = await jsonFetch<{
      result: { strictnessLevel: number; chosenStrategy: string; totalCost: number };
    }>('/api/aostar/plan', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ strictnessLevel: 1, overrideHour24: 15 }),
    });
    assert.equal(planL1.status, 200);
    assert.equal(planL1.data.result.strictnessLevel, 1);

    const planL4 = await jsonFetch<{
      result: {
        strictnessLevel: number;
        chosenStrategy: string;
        solutionGraph: { nodes: Array<{ id: string; pruned?: boolean; impossible?: boolean }> };
      };
    }>('/api/aostar/plan', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ strictnessLevel: 4, overrideHour24: 15 }),
    });
    assert.equal(planL4.status, 200);
    assert.equal(planL4.data.result.strictnessLevel, 4);
    assert.equal(planL4.data.result.chosenStrategy, 'Deep Focus Strategy');
    const gentleNode = planL4.data.result.solutionGraph.nodes.find((n) => n.id === 'STRAT_GENTLE');
    assert.ok(gentleNode?.impossible && gentleNode?.pruned);

    // Complete task -> excluded from pending AO* leaves cleanly
    await jsonFetch(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });

    const latestAfterDone = await jsonFetch<{
      latest: { solutionGraph: { nodes: Array<{ taskId?: string | null }> } };
    }>('/api/aostar/latest', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(
      latestAfterDone.data.latest.solutionGraph.nodes.some((n) => n.taskId === taskId),
      false
    );

    await jsonFetch(`/api/tasks/${taskId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
  });
});


