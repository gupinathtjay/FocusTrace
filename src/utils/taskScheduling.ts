export const MIN_TASK_DURATION_MIN = 1;
export const MAX_TASK_DURATION_MIN = 480;
export const DEFAULT_TASK_DURATION_MIN = 45;
export const DEFAULT_FOCUS_DURATION_MIN = 25;

export interface TaskDurationTarget {
  estimatedMinutes: number;
  completedMinutes?: number | null;
  status?: string;
}

export interface FocusTimerSessionLike {
  status: string;
  startedAt: string | Date;
  actualDurationSec?: number | null;
  plannedDurationMin: number;
}

export function clampTaskDuration(
  value: unknown,
  fallback: number = DEFAULT_TASK_DURATION_MIN
): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(MIN_TASK_DURATION_MIN, Math.min(MAX_TASK_DURATION_MIN, Math.round(num)));
}

export function clampFocusDuration(
  value: unknown,
  fallback: number = DEFAULT_FOCUS_DURATION_MIN
): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(MIN_TASK_DURATION_MIN, Math.min(MAX_TASK_DURATION_MIN, Math.round(num)));
}

export function getTaskRemainingMinutes(task: TaskDurationTarget | null | undefined): number {
  if (!task) return 0;
  if (task.status === 'COMPLETED') return 0;
  const est = Math.max(0, Number(task.estimatedMinutes) || 0);
  const done = Math.max(0, Number(task.completedMinutes) || 0);
  return Math.max(0, est - done);
}

export function resolveFocusDurationForTask(
  task: TaskDurationTarget | null | undefined,
  fallback: number = DEFAULT_FOCUS_DURATION_MIN
): number {
  if (!task || task.status === 'COMPLETED') {
    return clampFocusDuration(fallback, DEFAULT_FOCUS_DURATION_MIN);
  }
  const remaining = getTaskRemainingMinutes(task);
  if (remaining <= 0) {
    return clampFocusDuration(task.estimatedMinutes, fallback);
  }
  return clampFocusDuration(remaining, fallback);
}

export function computeSessionElapsedSec(
  session: FocusTimerSessionLike,
  nowMs: number = Date.now()
): number {
  const accumulated = Math.max(0, Math.round(Number(session.actualDurationSec) || 0));
  if (session.status !== 'RUNNING') {
    return accumulated;
  }
  const startedMs =
    session.startedAt instanceof Date
      ? session.startedAt.getTime()
      : new Date(session.startedAt).getTime();
  const runningSec = Number.isFinite(startedMs)
    ? Math.max(0, Math.floor((nowMs - startedMs) / 1000))
    : 0;
  return accumulated + runningSec;
}

export function computeSessionRemainingSec(
  session: FocusTimerSessionLike | null | undefined,
  nowMs: number = Date.now()
): number {
  if (!session) return 0;
  const plannedMin = Math.max(1, Number(session.plannedDurationMin) || DEFAULT_FOCUS_DURATION_MIN);
  const totalSec = plannedMin * 60;
  const elapsedSec = computeSessionElapsedSec(session, nowMs);
  return Math.max(0, totalSec - elapsedSec);
}
