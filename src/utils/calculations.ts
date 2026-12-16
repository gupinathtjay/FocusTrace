export type TimeframeCategory = 'morning' | 'afternoon' | 'evening' | 'night' | 'late_night';

export interface TaskLike {
  id: string;
  title: string;
  category: string;
  taskNature: string; // MANDATORY | OPTIONAL | HABIT | CAREER_GOAL
  priority: string; // CRITICAL | HIGH | MEDIUM | LOW
  status: string; // PENDING | IN_PROGRESS | COMPLETED
  estimatedMinutes: number;
  completedMinutes?: number;
  deadline?: string | Date | null;
  scheduledDate: string;
  preferredStartTime?: string | null;
  preferredEndTime?: string | null;
  prerequisiteTaskId?: string | null;
}

export interface TaskMetricsSummary {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  mandatoryTotal: number;
  mandatoryPending: number;
  optionalPending: number;
  completionPercentage: number;
  remainingWorkMinutes: number;
  mandatoryRemainingMinutes: number;
  closestDeadlineTask: { id: string; title: string; deadline: string; minutesUntil: number } | null;
  feasibleInRemainingDay: boolean;
}

export interface DisciplineScoreInput {
  productiveMinutes: number;
  distractionMinutes: number;
  totalScreenMinutes: number;
  tasksCompleted: number;
  tasksTotal: number;
  sleepDurationMinutes: number | null;
  targetSleepMinutes?: number;
  scheduledAlarmTime: string | null; // HH:mm
  actualWakeTime: string | null; // HH:mm
  snoozeCount: number | null;
  hasActivityData: boolean;
  hasRoutineData: boolean;
}

export interface DisciplineScoreOutput {
  disciplineScore: number; // DS = 0.35P + 0.25R + 0.20S + 0.20W
  productivityScore: number; // P (0-100)
  distractionControlScore: number; // R (0-100)
  sleepConsistencyScore: number; // S (0-100)
  wakeupDisciplineScore: number; // W (0-100)
  contributions: {
    productivity: number;
    distractionControl: number;
    sleepConsistency: number;
    wakeupDiscipline: number;
  };
  missingDataFlags: string[];
  policyNote: string;
}

export function getTimeframeForHour(hour24: number): TimeframeCategory {
  const h = ((hour24 % 24) + 24) % 24;
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 21) return 'evening';
  if (h >= 21 && h <= 23) return 'night';
  return 'late_night';
}

export function getLocalTimeParts(timezone: string, now: Date = new Date()): {
  hour: number;
  minute: number;
  minutesFromMidnight: number;
  dateKey: string;
  timeframe: TimeframeCategory;
  formattedTime: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    const year = get('year');
    const month = get('month');
    const day = get('day');
    let hour = Number(get('hour'));
    if (hour === 24) hour = 0;
    const minute = Number(get('minute'));

    return {
      hour,
      minute,
      minutesFromMidnight: hour * 60 + minute,
      dateKey: `${year}-${month}-${day}`,
      timeframe: getTimeframeForHour(hour),
      formattedTime: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    };
  } catch {
    const h = now.getHours();
    const m = now.getMinutes();
    return {
      hour: h,
      minute: m,
      minutesFromMidnight: h * 60 + m,
      dateKey: now.toISOString().slice(0, 10),
      timeframe: getTimeframeForHour(h),
      formattedTime: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
    };
  }
}

export function parseHHMMToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return null;
  const [h, m] = hhmm.trim().split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function computeAvailableMinutesUntilSleep(
  currentMinutesFromMidnight: number,
  sleepWindowStart: string
): number {
  const sleepMin = parseHHMMToMinutes(sleepWindowStart) ?? 23 * 60 + 30;
  if (currentMinutesFromMidnight < sleepMin) {
    return sleepMin - currentMinutesFromMidnight;
  }
  // Already past target sleep window: do not encourage sleep deprivation
  return 0;
}

export function computeTaskMetrics(
  tasks: TaskLike[],
  availableMinutes: number,
  now: Date = new Date()
): TaskMetricsSummary {
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'COMPLETED').length;
  const pendingList = tasks.filter((t) => t.status !== 'COMPLETED');
  const pendingTasks = pendingList.length;

  const mandatoryPendingList = pendingList.filter(
    (t) => (t.taskNature || 'MANDATORY').toUpperCase() === 'MANDATORY'
  );
  const mandatoryTotal = tasks.filter(
    (t) => (t.taskNature || 'MANDATORY').toUpperCase() === 'MANDATORY'
  ).length;
  const mandatoryPending = mandatoryPendingList.length;
  const optionalPending = pendingTasks - mandatoryPending;

  let overdueTasks = 0;
  let remainingWorkMinutes = 0;
  let mandatoryRemainingMinutes = 0;
  let closestDeadlineTask: TaskMetricsSummary['closestDeadlineTask'] = null;

  for (const t of pendingList) {
    const est = Math.max(0, Number(t.estimatedMinutes) || 0);
    const done = Math.max(0, Number(t.completedMinutes) || 0);
    const rem = Math.max(0, est - done);
    remainingWorkMinutes += rem;
    if ((t.taskNature || 'MANDATORY').toUpperCase() === 'MANDATORY') {
      mandatoryRemainingMinutes += rem;
    }

    if (t.deadline) {
      const dlDate = new Date(t.deadline);
      if (!Number.isNaN(dlDate.getTime())) {
        const diffMin = Math.round((dlDate.getTime() - now.getTime()) / 60000);
        if (diffMin < 0) {
          // Only treat mandatory/career tasks as overdue obligations when past deadline
          if ((t.taskNature || 'MANDATORY').toUpperCase() !== 'OPTIONAL') {
            overdueTasks += 1;
          }
        }
        if (
          closestDeadlineTask === null ||
          diffMin < closestDeadlineTask.minutesUntil
        ) {
          closestDeadlineTask = {
            id: t.id,
            title: t.title,
            deadline: dlDate.toISOString(),
            minutesUntil: diffMin,
          };
        }
      }
    }
  }

  const completionPercentage =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 1000) / 10 : 100;

  return {
    totalTasks,
    completedTasks,
    pendingTasks,
    overdueTasks,
    mandatoryTotal,
    mandatoryPending,
    optionalPending,
    completionPercentage,
    remainingWorkMinutes,
    mandatoryRemainingMinutes,
    closestDeadlineTask,
    feasibleInRemainingDay: mandatoryRemainingMinutes <= availableMinutes,
  };
}

export function clampScore(val: number): number {
  return Math.round(Math.max(0, Math.min(100, val)) * 10) / 10;
}

/**
 * Deterministic Discipline Score formula:
 * DS = 0.35P + 0.25R + 0.20S + 0.20W
 * Never fabricates missing data; discloses missing-data policy explicitly.
 */
export function calculateDisciplineScore(input: DisciplineScoreInput): DisciplineScoreOutput {
  const missingDataFlags: string[] = [];

  // P: Productivity Score (0-100) — weighted blend of task completion rate & productive screen ratio
  let P = 0;
  const hasTasks = input.tasksTotal > 0;
  const taskRate = hasTasks ? (input.tasksCompleted / input.tasksTotal) * 100 : null;
  const productiveRatio =
    input.totalScreenMinutes > 0
      ? (input.productiveMinutes / input.totalScreenMinutes) * 100
      : null;

  if (taskRate !== null && productiveRatio !== null) {
    P = clampScore(0.6 * taskRate + 0.4 * productiveRatio);
  } else if (taskRate !== null) {
    P = clampScore(taskRate);
    missingDataFlags.push('ACTIVITY_SCREEN_DATA_UNAVAILABLE');
  } else if (productiveRatio !== null) {
    P = clampScore(productiveRatio);
    missingDataFlags.push('TASK_DATA_UNAVAILABLE');
  } else {
    P = 0;
    missingDataFlags.push('PRODUCTIVITY_DATA_UNAVAILABLE');
  }

  // R: Distraction Control Score (0-100) — penalizes high distraction share
  let R = 0;
  if (input.hasActivityData && input.totalScreenMinutes > 0) {
    const distractionRatio = input.distractionMinutes / input.totalScreenMinutes;
    R = clampScore((1 - distractionRatio) * 100);
  } else {
    R = 0;
    missingDataFlags.push('DISTRACTION_TELEMETRY_UNAVAILABLE');
  }

  // S: Sleep Consistency Score (0-100)
  let S = 0;
  const targetSleep = input.targetSleepMinutes ?? 480; // 8h default
  if (input.hasRoutineData && input.sleepDurationMinutes !== null && input.sleepDurationMinutes > 0) {
    const deviation = Math.abs(input.sleepDurationMinutes - targetSleep);
    // -15 pts per hour of deviation from target sleep duration
    S = clampScore(100 - (deviation / 60) * 15);
  } else {
    S = 0;
    missingDataFlags.push('SLEEP_RECORD_UNAVAILABLE');
  }

  // W: Wake-up Discipline Score (0-100)
  let W = 0;
  const alarmMin = parseHHMMToMinutes(input.scheduledAlarmTime);
  const wakeMin = parseHHMMToMinutes(input.actualWakeTime);
  if (input.hasRoutineData && alarmMin !== null && wakeMin !== null) {
    const lateWakeMin = Math.max(0, wakeMin - alarmMin);
    const snoozes = Math.max(0, input.snoozeCount ?? 0);
    // -1.5 pts per minute late + -10 pts per snooze
    W = clampScore(100 - lateWakeMin * 1.5 - snoozes * 10);
  } else {
    W = 0;
    missingDataFlags.push('WAKEUP_ALARM_RECORD_UNAVAILABLE');
  }

  const contribP = Math.round(0.35 * P * 10) / 10;
  const contribR = Math.round(0.25 * R * 10) / 10;
  const contribS = Math.round(0.20 * S * 10) / 10;
  const contribW = Math.round(0.20 * W * 10) / 10;
  const ds = clampScore(contribP + contribR + contribS + contribW);

  const policyNote =
    missingDataFlags.length === 0
      ? 'All four discipline components (P, R, S, W) verified from recorded session data.'
      : `Missing-data policy applied: unavailable components (${missingDataFlags.join(', ')}) are scored 0 rather than fabricated.`;

  return {
    disciplineScore: ds,
    productivityScore: P,
    distractionControlScore: R,
    sleepConsistencyScore: S,
    wakeupDisciplineScore: W,
    contributions: {
      productivity: contribP,
      distractionControl: contribR,
      sleepConsistency: contribS,
      wakeupDiscipline: contribW,
    },
    missingDataFlags,
    policyNote,
  };
}

export function formatMinutesHuman(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}m`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}
