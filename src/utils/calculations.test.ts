import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDisciplineScore,
  computeAvailableMinutesUntilSleep,
  computeTaskMetrics,
  getTimeframeForHour,
} from './calculations';

test('Discipline Score follows exact formula DS = 0.35P + 0.25R + 0.20S + 0.20W', () => {
  const res = calculateDisciplineScore({
    productiveMinutes: 180,
    distractionMinutes: 20,
    totalScreenMinutes: 200, // 90% productive, 10% distraction -> R=90
    tasksCompleted: 4,
    tasksTotal: 4, // 100% -> P = 0.6*100 + 0.4*90 = 96
    sleepDurationMinutes: 480, // exact 8h -> S=100
    targetSleepMinutes: 480,
    scheduledAlarmTime: '07:00',
    actualWakeTime: '07:00',
    snoozeCount: 0, // W=100
    hasActivityData: true,
    hasRoutineData: true,
  });

  assert.equal(res.productivityScore, 96);
  assert.equal(res.distractionControlScore, 90);
  assert.equal(res.sleepConsistencyScore, 100);
  assert.equal(res.wakeupDisciplineScore, 100);
  // 0.35*96 (33.6) + 0.25*90 (22.5) + 20 + 20 = 96.1
  assert.equal(res.disciplineScore, 96.1);
  assert.equal(res.missingDataFlags.length, 0);
});

test('Discipline Score missing-data policy never fabricates unavailable sleep/activity data', () => {
  const res = calculateDisciplineScore({
    productiveMinutes: 0,
    distractionMinutes: 0,
    totalScreenMinutes: 0,
    tasksCompleted: 2,
    tasksTotal: 4,
    sleepDurationMinutes: null,
    scheduledAlarmTime: null,
    actualWakeTime: null,
    snoozeCount: null,
    hasActivityData: false,
    hasRoutineData: false,
  });

  assert.equal(res.productivityScore, 50);
  assert.equal(res.distractionControlScore, 0);
  assert.equal(res.sleepConsistencyScore, 0);
  assert.equal(res.wakeupDisciplineScore, 0);
  assert.equal(res.disciplineScore, 17.5);
  assert.ok(res.missingDataFlags.includes('SLEEP_RECORD_UNAVAILABLE'));
  assert.ok(res.missingDataFlags.includes('DISTRACTION_TELEMETRY_UNAVAILABLE'));
});

test('Timeframe categorization covers all 5 daily bands accurately', () => {
  assert.equal(getTimeframeForHour(5), 'morning');
  assert.equal(getTimeframeForHour(11), 'morning');
  assert.equal(getTimeframeForHour(12), 'afternoon');
  assert.equal(getTimeframeForHour(16), 'afternoon');
  assert.equal(getTimeframeForHour(17), 'evening');
  assert.equal(getTimeframeForHour(20), 'evening');
  assert.equal(getTimeframeForHour(21), 'night');
  assert.equal(getTimeframeForHour(23), 'night');
  assert.equal(getTimeframeForHour(0), 'late_night');
  assert.equal(getTimeframeForHour(4), 'late_night');
});

test('Task metrics distinguish mandatory vs optional tasks and calculate completion percentage', () => {
  const now = new Date('2026-12-07T14:00:00Z');
  const metrics = computeTaskMetrics(
    [
      { id: '1', title: 'COA', category: 'assignment', taskNature: 'MANDATORY', priority: 'HIGH', status: 'PENDING', estimatedMinutes: 60, completedMinutes: 15, deadline: '2026-12-07T13:00:00Z', scheduledDate: '2026-12-07' },
      { id: '2', title: 'Algo', category: 'programming', taskNature: 'MANDATORY', priority: 'HIGH', status: 'COMPLETED', estimatedMinutes: 45, scheduledDate: '2026-12-07' },
      { id: '3', title: 'Optional video', category: 'daily', taskNature: 'OPTIONAL', priority: 'LOW', status: 'PENDING', estimatedMinutes: 30, deadline: '2026-12-07T12:00:00Z', scheduledDate: '2026-12-07' },
    ],
    180,
    now
  );

  assert.equal(metrics.totalTasks, 3);
  assert.equal(metrics.completedTasks, 1);
  assert.equal(metrics.pendingTasks, 2);
  assert.equal(metrics.mandatoryPending, 1);
  assert.equal(metrics.optionalPending, 1);
  // Optional past-deadline task is NOT counted as overdue obligation
  assert.equal(metrics.overdueTasks, 1);
  assert.equal(metrics.remainingWorkMinutes, 75); // (60-15) + 30
  assert.equal(metrics.mandatoryRemainingMinutes, 45);
  assert.equal(metrics.completionPercentage, 33.3);
  assert.equal(metrics.feasibleInRemainingDay, true);
});

test('Available time stops at sleep window and returns 0 past bedtime', () => {
  assert.equal(computeAvailableMinutesUntilSleep(21 * 60, '23:30'), 150);
  assert.equal(computeAvailableMinutesUntilSleep(23 * 60 + 45, '23:30'), 0);
});
