import { ArrowRight, CheckCircle2, Clock, Cpu, Laptop, Network, Plus } from 'lucide-react';
import { ChartCanvas } from '../components/common/ChartCanvas';
import { Panel } from '../components/common/States';
import type {
  AOStarResultPayload,
  AStarResultPayload,
  ApplicationItem,
  DailyRoutineItem,
  DeviceRecord,
  DisciplineResult,
  FocusTraceUser,
  NavSection,
  TaskItem,
  TaskMetrics,
} from '../types/focustrace';
import { formatMinutesHuman } from '../utils/calculations';
import { resolveFocusDurationForTask } from '../utils/taskScheduling';

export function DashboardPage({
  user,
  discipline,
  tasks,
  metrics,
  applications,
  websites,
  routines,
  devices,
  dailySeries,
  activitySummary,
  latestAstar,
  latestAostar,
  syncStatus,
  onNavigate,
  onToggleTaskComplete,
  onRunAStar,
  onRunAOStar,
  onStartFocus,
}: {
  user: FocusTraceUser;
  discipline: DisciplineResult | null;
  tasks: TaskItem[];
  metrics: TaskMetrics | null;
  applications: ApplicationItem[];
  websites: Array<{ domain: string; categorySlug: string; totalSec: number; visits: number; isDistracting: boolean }>;
  routines: DailyRoutineItem[];
  devices: DeviceRecord[];
  dailySeries: Array<{ dateKey: string; productiveMin: number; distractionMin: number; totalMin: number }>;
  activitySummary: { totalMinutes: number; productiveMinutes: number; distractionMinutes: number; hasDemoRecords: boolean } | null;
  latestAstar: AStarResultPayload | null;
  latestAostar: AOStarResultPayload | null;
  syncStatus: 'connected' | 'reconnecting' | 'disconnected';
  onNavigate: (tab: NavSection) => void;
  onToggleTaskComplete: (task: TaskItem) => Promise<void>;
  onRunAStar: () => Promise<void>;
  onRunAOStar: () => Promise<void>;
  onStartFocus: (taskId: string | null, title: string, durationMin: number) => Promise<void>;
}) {
  const todayRoutine = routines[0] ?? null;
  const pendingTasks = tasks.filter((t) => t.status !== 'COMPLETED');
  const reminders = pendingTasks.filter((t) => t.deadline).slice(0, 4);
  const focusTargetTask =
    (latestAstar?.recommendedTaskId
      ? pendingTasks.find((t) => t.id === latestAstar.recommendedTaskId)
      : null) ??
    pendingTasks[0] ??
    null;
  const quickFocusMin = resolveFocusDurationForTask(
    focusTargetTask,
    latestAstar?.suggestedSessionMin || 25
  );

  const trendLabels = dailySeries.length > 0 ? dailySeries.map((d) => d.dateKey.slice(5)) : ['Today'];
  const trendProductive =
    dailySeries.length > 0 ? dailySeries.map((d) => d.productiveMin) : [activitySummary?.productiveMinutes ?? 0];
  const trendDistraction =
    dailySeries.length > 0 ? dailySeries.map((d) => d.distractionMin) : [activitySummary?.distractionMinutes ?? 0];

  const topApps = applications.slice(0, 6);
  const topSites = websites.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Welcome & Primary CTA Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#F9FAFB] text-balance">
            Welcome back, {user.profile?.displayName || user.email.split('@')[0]}
          </h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            {user.profile?.careerGoal || 'Personal Productivity & Digital Well-being'} ·{' '}
            {devices.filter((d) => d.status === 'CONNECTED').length} device(s) connected ·{' '}
            {syncStatus === 'connected' ? 'Real-time sync active' : 'Offline buffer ready'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>New Task</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onStartFocus(
                focusTargetTask?.id ?? null,
                focusTargetTask?.title || 'Deep Focus Sprint',
                quickFocusMin
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-4 py-2 text-sm font-medium text-[#F9FAFB] hover:border-slate-600 whitespace-nowrap shrink-0"
          >
            <Clock className="h-4 w-4 text-[#10B981]" />
            <span>Start {quickFocusMin}m Focus</span>
          </button>
        </div>
      </div>

      {/* KPI Strip: Discipline Score, Screen Time, Productive vs Distraction, Tasks, Sleep/Wake */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Discipline Score</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-[#F9FAFB] tabular-nums">
              {discipline ? discipline.disciplineScore.toFixed(1) : '0.0'}
            </span>
            <span className="font-mono text-xs text-[#9CA3AF]">/ 100</span>
          </div>
          <div className="mt-2 text-xs text-[#9CA3AF] font-mono">
            P {discipline?.productivityScore ?? 0} · R {discipline?.distractionControlScore ?? 0} · S{' '}
            {discipline?.sleepConsistencyScore ?? 0} · W {discipline?.wakeupDisciplineScore ?? 0}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Total Screen Time</div>
          <div className="mt-1.5 font-mono text-3xl font-bold text-[#F9FAFB] tabular-nums">
            {formatMinutesHuman(activitySummary?.totalMinutes ?? 0)}
          </div>
          <div className="mt-2 text-xs text-[#9CA3AF]">
            Productive {formatMinutesHuman(activitySummary?.productiveMinutes ?? 0)} · Distraction{' '}
            {formatMinutesHuman(activitySummary?.distractionMinutes ?? 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Today&apos;s Tasks</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-[#10B981] tabular-nums">
              {metrics?.completedTasks ?? 0}
            </span>
            <span className="font-mono text-sm text-[#9CA3AF] tabular-nums">
              / {metrics?.totalTasks ?? 0} done
            </span>
          </div>
          <div className="mt-2 text-xs text-[#F59E0B] font-mono">
            {metrics?.pendingTasks ?? 0} pending · {formatMinutesHuman(metrics?.remainingWorkMinutes ?? 0)} left
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Sleep &amp; Wake Routine</div>
          <div className="mt-1.5 font-mono text-3xl font-bold text-[#F9FAFB] tabular-nums">
            {todayRoutine?.sleepDurationMin ? formatMinutesHuman(todayRoutine.sleepDurationMin) : 'Not logged'}
          </div>
          <div className="mt-2 text-xs text-[#9CA3AF] font-mono">
            Wake {todayRoutine?.actualWakeTime || '—'} · Snoozes {todayRoutine?.snoozeCount ?? 0}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Synchronization</div>
          <div className="mt-1.5 text-lg font-semibold text-[#F9FAFB]">
            {devices.length} Registered
          </div>
          <div className="mt-2 text-xs text-[#9CA3AF]">
            {devices.filter((d) => d.status === 'CONNECTED').length} online · Socket.IO{' '}
            {syncStatus}
          </div>
        </div>
      </div>

      {/* Charts Row: Productivity Trend, Application Usage, Website Usage */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Panel
          title="Productivity Trend"
          subtitle="Productive vs distraction minutes across recorded days"
          className="lg:col-span-1"
        >
          <ChartCanvas
            type="line"
            ariaLabel="Productivity trend line chart"
            height={210}
            data={{
              labels: trendLabels,
              datasets: [
                {
                  label: 'Productive (m)',
                  data: trendProductive,
                  borderColor: '#10B981',
                  backgroundColor: 'rgba(16, 185, 129, 0.14)',
                  fill: true,
                  tension: 0.3,
                },
                {
                  label: 'Distraction (m)',
                  data: trendDistraction,
                  borderColor: '#F59E0B',
                  backgroundColor: 'rgba(245, 158, 11, 0.10)',
                  fill: true,
                  tension: 0.3,
                },
              ],
            }}
          />
        </Panel>

        <Panel
          title="Application Usage"
          subtitle="Minutes per tracked application"
          action={
            <button
              type="button"
              onClick={() => onNavigate('applications')}
              className="text-xs text-[#3B82F6] hover:underline whitespace-nowrap"
            >
              Manage Apps
            </button>
          }
        >
          {topApps.length > 0 ? (
            <ChartCanvas
              type="bar"
              ariaLabel="Application usage bar chart"
              height={210}
              data={{
                labels: topApps.map((a) => a.name),
                datasets: [
                  {
                    label: 'Minutes',
                    data: topApps.map((a) => a.totalMinutes),
                    backgroundColor: topApps.map((a) =>
                      a.categorySlug === 'productive'
                        ? '#3B82F6'
                        : a.categorySlug === 'entertainment'
                        ? '#F59E0B'
                        : '#8B5CF6'
                    ),
                    borderRadius: 4,
                  },
                ],
              }}
            />
          ) : (
            <p className="py-12 text-center text-sm text-[#9CA3AF]">
              No application usage logged yet.
            </p>
          )}
        </Panel>

        <Panel
          title="Website Usage"
          subtitle="Visited domains by duration"
          action={
            <button
              type="button"
              onClick={() => onNavigate('websites')}
              className="text-xs text-[#3B82F6] hover:underline whitespace-nowrap"
            >
              View Domains
            </button>
          }
        >
          {topSites.length > 0 ? (
            <ChartCanvas
              type="doughnut"
              ariaLabel="Website usage doughnut chart"
              height={210}
              data={{
                labels: topSites.map((s) => s.domain),
                datasets: [
                  {
                    data: topSites.map((s) => Math.max(1, Math.round(s.totalSec / 60))),
                    backgroundColor: ['#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#64748B'],
                    borderWidth: 0,
                  },
                ],
              }}
            />
          ) : (
            <p className="py-12 text-center text-sm text-[#9CA3AF]">
              Connect Chromium extension or log website visits to populate chart.
            </p>
          )}
        </Panel>
      </div>

      {/* AI Planners & Tasks Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Pending Tasks & Upcoming Reminders */}
        <Panel
          title="Priority Tasks & Deadlines"
          subtitle="Synchronized across PC, Android, and Web"
          action={
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="inline-flex items-center gap-1 text-xs text-[#3B82F6] hover:underline whitespace-nowrap"
            >
              <span>All Tasks</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          }
        >
          {pendingTasks.length === 0 ? (
            <p className="py-6 text-sm text-[#10B981]">
              All daily tasks completed. Unfinished-task interventions are paused automatically.
            </p>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {pendingTasks.slice(0, 5).map((task) => (
                <li key={task.id} className="flex items-center justify-between gap-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => onToggleTaskComplete(task)}
                    aria-label={`Mark '${task.title}' complete`}
                    className="flex items-center gap-2.5 text-left min-w-0 group"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4B5563] group-hover:text-[#10B981]" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[#F9FAFB]">
                        {task.title}
                      </div>
                      <div className="text-xs text-[#9CA3AF] font-mono">
                        {task.priority} · {task.taskNature} · {task.estimatedMinutes}m
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {reminders.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-800/80">
              <div className="text-xs font-medium text-[#9CA3AF] mb-2">Upcoming Deadlines</div>
              <ul className="space-y-1.5 text-xs">
                {reminders.map((r) => (
                  <li key={r.id} className="flex items-center justify-between text-[#D1D5DB]">
                    <span className="truncate pr-2">{r.title}</span>
                    <span className="font-mono text-[#F59E0B] shrink-0">
                      {r.deadline ? new Date(r.deadline).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>

        {/* A* Schedule Optimizer Preview */}
        <Panel
          title="A* Optimized Schedule"
          subtitle="Python A* state-space priority schedule"
          action={
            <button
              type="button"
              onClick={onRunAStar}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-[#F9FAFB] hover:border-[#3B82F6] whitespace-nowrap"
            >
              <Cpu className="h-3.5 w-3.5 text-[#3B82F6]" />
              <span>Run A*</span>
            </button>
          }
        >
          {latestAstar ? (
            <div className="space-y-3">
              <p className="text-xs text-[#D1D5DB]">{latestAstar.explanation}</p>
              <div className="space-y-2">
                {(latestAstar.scheduledSlots ?? latestAstar.recommendedSequence ?? []).slice(0, 4).map((slot) => (
                  <div
                    key={slot.taskId}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#080B12] px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-[#F9FAFB]">{slot.title}</span>
                    <span className="font-mono text-[#3B82F6] shrink-0 tabular-nums">
                      {slot.startTime}–{slot.endTime}
                    </span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('astar')}
                className="text-xs text-[#3B82F6] hover:underline"
              >
                Inspect full A* search path
              </button>
            </div>
          ) : (
            <div className="py-6 text-center">
              <p className="text-sm text-[#9CA3AF]">No A* schedule generated yet.</p>
              <button
                type="button"
                onClick={onRunAStar}
                className="mt-3 rounded-lg bg-[#3B82F6] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
              >
                Optimize Today&apos;s Schedule
              </button>
            </div>
          )}
        </Panel>

        {/* AO* Strategy Recommendations & Connected Devices */}
        <Panel
          title="AO* Strategy & Devices"
          subtitle="AND-OR distraction-control plan"
          action={
            <button
              type="button"
              onClick={onRunAOStar}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-[#F9FAFB] hover:border-[#8B5CF6] whitespace-nowrap"
            >
              <Network className="h-3.5 w-3.5 text-[#8B5CF6]" />
              <span>Run AO*</span>
            </button>
          }
        >
          {latestAostar ? (
            <div className="space-y-3">
              <div className="text-sm font-semibold text-[#F9FAFB]">
                {latestAostar.chosenStrategy || 'AO* Strategy Bundle'}
              </div>
              <p className="text-xs text-[#9CA3AF]">{latestAostar.explanation}</p>
              <ul className="space-y-1 text-xs text-[#D1D5DB]">
                {(latestAostar.actionDetails ?? []).slice(0, 4).map((act) => (
                  <li key={act.code} className="font-mono">
                    [{act.code}] {act.name}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-[#9CA3AF]">
              Click Run AO* to evaluate the AND-OR intervention graph.
            </p>
          )}

          <div className="mt-4 pt-3 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-xs text-[#9CA3AF] mb-2">
              <span className="inline-flex items-center gap-1.5">
                <Laptop className="h-3.5 w-3.5" />
                <span>Connected Devices</span>
              </span>
              <button
                type="button"
                onClick={() => onNavigate('devices')}
                className="text-[#3B82F6] hover:underline"
              >
                Manage
              </button>
            </div>
            <ul className="space-y-1.5 text-xs">
              {devices.slice(0, 3).map((d) => (
                <li key={d.id} className="flex items-center justify-between text-[#D1D5DB]">
                  <span className="truncate">{d.name}</span>
                  <span
                    className={`font-mono ${
                      d.status === 'CONNECTED' ? 'text-[#10B981]' : 'text-[#9CA3AF]'
                    }`}
                  >
                    {d.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
      </div>
    </div>
  );
}
