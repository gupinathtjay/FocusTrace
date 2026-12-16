import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampFocusDuration,
  clampTaskDuration,
  computeSessionElapsedSec,
  computeSessionRemainingSec,
  getTaskRemainingMinutes,
  resolveFocusDurationForTask,
} from './taskScheduling';

test('clampTaskDuration and clampFocusDuration enforce 1..480 bounds and preserve custom values', () => {
  assert.equal(clampTaskDuration(37), 37);
  assert.equal(clampTaskDuration('95'), 95);
  assert.equal(clampTaskDuration(2), 2);
  assert.equal(clampTaskDuration(0), 1);
  assert.equal(clampTaskDuration(720), 480);
  assert.equal(clampTaskDuration(''), 1);
  assert.equal(clampTaskDuration(Number.NaN), 45);

  assert.equal(clampFocusDuration(180), 180);
  assert.equal(clampFocusDuration(300), 300);
  assert.equal(clampFocusDuration(0), 1);
  assert.equal(clampFocusDuration(600), 480);
});

test('getTaskRemainingMinutes and resolveFocusDurationForTask follow custom remaining minutes', () => {
  assert.equal(getTaskRemainingMinutes({ estimatedMinutes: 90, completedMinutes: 30 }), 60);
  assert.equal(
    getTaskRemainingMinutes({ estimatedMinutes: 45, completedMinutes: 10, status: 'COMPLETED' }),
    0
  );

  assert.equal(
    resolveFocusDurationForTask({ estimatedMinutes: 37, completedMinutes: 0, status: 'PENDING' }),
    37
  );
  assert.equal(
    resolveFocusDurationForTask({ estimatedMinutes: 95, completedMinutes: 25, status: 'IN_PROGRESS' }),
    70
  );
  assert.equal(
    resolveFocusDurationForTask({ estimatedMinutes: 40, completedMinutes: 40, status: 'COMPLETED' }, 25),
    25
  );
  assert.equal(resolveFocusDurationForTask(null, 25), 25);
});

test('computeSessionElapsedSec and computeSessionRemainingSec preserve accumulated time across pause and resume', () => {
  const baseMs = Date.UTC(2026, 11, 12, 10, 0, 0);

  // Running cleanly for 5m out of 37m
  const runningSession = {
    status: 'RUNNING',
    startedAt: new Date(baseMs).toISOString(),
    actualDurationSec: 0,
    plannedDurationMin: 37,
  };
  assert.equal(computeSessionElapsedSec(runningSession, baseMs + 300_000), 300);
  assert.equal(computeSessionRemainingSec(runningSession, baseMs + 300_000), 37 * 60 - 300);

  // Paused at 300s, time passes by 10m -> elapsed stays 300s, remaining does not drop
  const pausedSession = {
    status: 'PAUSED',
    startedAt: new Date(baseMs).toISOString(),
    actualDurationSec: 300,
    plannedDurationMin: 37,
  };
  assert.equal(computeSessionElapsedSec(pausedSession, baseMs + 900_000), 300);
  assert.equal(computeSessionRemainingSec(pausedSession, baseMs + 900_000), 37 * 60 - 300);

  // Resumed with startedAt reset and actualDurationSec=300, 120s later -> elapsed=420s
  const resumedSession = {
    status: 'RUNNING',
    startedAt: new Date(baseMs + 900_000).toISOString(),
    actualDurationSec: 300,
    plannedDurationMin: 37,
  };
  assert.equal(computeSessionElapsedSec(resumedSession, baseMs + 1_020_000), 420);
  assert.equal(computeSessionRemainingSec(resumedSession, baseMs + 1_020_000), 37 * 60 - 420);
});
