import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { EmptyState, Panel } from '../components/common/States';
import type { FocusSessionItem, TaskItem, TaskMetrics } from '../types/focustrace';
import { formatMinutesHuman } from '../utils/calculations';
import {
  clampFocusDuration,
  clampTaskDuration,
  getTaskRemainingMinutes,
  resolveFocusDurationForTask,
} from '../utils/taskScheduling';

const DURATION_CHIPS = [15, 25, 45, 60, 90, 120] as const;

const PRIORITY_RANK: Record<string, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

function priorityBadgeStyle(priority: string): string {
  switch (priority) {
    case 'CRITICAL':
      return 'border-rose-500/40 bg-rose-500/15 text-rose-300';
    case 'HIGH':
      return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
    case 'MEDIUM':
      return 'border-blue-500/40 bg-blue-500/15 text-blue-300';
    default:
      return 'border-slate-700 bg-slate-800/80 text-[#9CA3AF]';
  }
}

export function TaskManagerPage({
  tasks,
  metrics,
  serverDateKey,
  onCreateTask,
  onToggleTask,
  onUpdateTask,
  onDeleteTask,
  onFocusTask,
}: {
  tasks: TaskItem[];
  metrics: TaskMetrics | null;
  serverDateKey?: string | null;
  onCreateTask: (payload: {
    title: string;
    description?: string;
    category: TaskItem['category'];
    taskNature: TaskItem['taskNature'];
    priority: TaskItem['priority'];
    estimatedMinutes: number;
    deadline?: string | null;
    scheduledDate?: string;
    preferredStartTime?: string | null;
    preferredEndTime?: string | null;
  }) => Promise<void>;
  onToggleTask: (task: TaskItem) => Promise<void>;
  onUpdateTask: (id: string, patch: Partial<TaskItem>) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onFocusTask?: (task: TaskItem) => void;
}) {
  const todayKey = serverDateKey || new Date().toISOString().slice(0, 10);

  const [filter, setFilter] = useState<'today' | 'upcoming' | 'completed' | 'overdue' | 'calendar'>('today');
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | TaskItem['priority']>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | TaskItem['category']>('ALL');
  const [sortBy, setSortBy] = useState<'priority' | 'deadline' | 'duration' | 'created'>('priority');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TaskItem['category']>('study');
  const [taskNature, setTaskNature] = useState<TaskItem['taskNature']>('MANDATORY');
  const [priority, setPriority] = useState<TaskItem['priority']>('HIGH');
  const [estimatedMinutesStr, setEstimatedMinutesStr] = useState('45');
  const [scheduledDate, setScheduledDate] = useState(todayKey);
  const [deadlineTime, setDeadlineTime] = useState('');
  const [preferredStartTime, setPreferredStartTime] = useState('');
  const [preferredEndTime, setPreferredEndTime] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Inline task editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMinutesStr, setEditMinutesStr] = useState('45');
  const [editPriority, setEditPriority] = useState<TaskItem['priority']>('HIGH');
  const [editNature, setEditNature] = useState<TaskItem['taskNature']>('MANDATORY');
  const [editPreferredStart, setEditPreferredStart] = useState('');
  const [editPreferredEnd, setEditPreferredEnd] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  useEffect(() => {
    setScheduledDate(todayKey);
  }, [todayKey]);

  const nowMs = Date.now();

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (filter === 'completed' && t.status !== 'COMPLETED') return false;
      if (filter === 'overdue') {
        const isOver =
          t.status !== 'COMPLETED' &&
          t.taskNature !== 'OPTIONAL' &&
          ((t.deadline && new Date(t.deadline).getTime() < nowMs) || t.scheduledDate < todayKey);
        if (!isOver) return false;
      }
      if (filter === 'upcoming' && !(t.scheduledDate > todayKey && t.status !== 'COMPLETED')) {
        return false;
      }
      if (filter === 'today' && !(t.scheduledDate <= todayKey || t.status !== 'COMPLETED')) {
        return false;
      }
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.description || ''} ${t.category} ${t.priority}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      // Completed tasks sink when viewing active tabs
      if (a.status === 'COMPLETED' && b.status !== 'COMPLETED') return 1;
      if (a.status !== 'COMPLETED' && b.status === 'COMPLETED') return -1;

      if (sortBy === 'priority') {
        const diff = (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
        if (diff !== 0) return diff;
      } else if (sortBy === 'deadline') {
        const da = a.deadline ? new Date(a.deadline).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.deadline ? new Date(b.deadline).getTime() : Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
      } else if (sortBy === 'duration') {
        if (a.estimatedMinutes !== b.estimatedMinutes) return b.estimatedMinutes - a.estimatedMinutes;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [tasks, filter, priorityFilter, categoryFilter, searchQuery, sortBy, todayKey, nowMs]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const durationMin = clampTaskDuration(estimatedMinutesStr, 45);
    setEstimatedMinutesStr(String(durationMin));
    setSubmitting(true);
    try {
      const targetDate = scheduledDate || todayKey;
      let deadlineIso: string | null = null;
      if (deadlineTime) {
        const dt = new Date(`${targetDate}T${deadlineTime}:00`);
        if (!Number.isNaN(dt.getTime())) deadlineIso = dt.toISOString();
      }
      await onCreateTask({
        title: title.trim(),
        description: description.trim() || undefined,
        category,
        taskNature,
        priority,
        estimatedMinutes: durationMin,
        deadline: deadlineIso,
        scheduledDate: targetDate,
        preferredStartTime: preferredStartTime || null,
        preferredEndTime: preferredEndTime || null,
      });
      setTitle('');
      setDescription('');
      setDeadlineTime('');
      setPreferredStartTime('');
      setPreferredEndTime('');
    } finally {
      setSubmitting(false);
    }
  };

  const beginEdit = (task: TaskItem) => {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditMinutesStr(String(task.estimatedMinutes));
    setEditPriority(task.priority);
    setEditNature(task.taskNature);
    setEditPreferredStart(task.preferredStartTime || '');
    setEditPreferredEnd(task.preferredEndTime || '');
  };

  const saveEdit = async (task: TaskItem) => {
    if (!editTitle.trim()) return;
    setEditSaving(true);
    try {
      const nextEst = clampTaskDuration(editMinutesStr, task.estimatedMinutes);
      await onUpdateTask(task.id, {
        title: editTitle.trim(),
        estimatedMinutes: nextEst,
        priority: editPriority,
        taskNature: editNature,
        preferredStartTime: editPreferredStart || null,
        preferredEndTime: editPreferredEnd || null,
      });
      setEditingId(null);
    } finally {
      setEditSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Task Statistics Header */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Total Scheduled</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
            {metrics?.totalTasks ?? tasks.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Completed</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#10B981] tabular-nums">
            {metrics?.completedTasks ?? 0} ({metrics?.completionPercentage ?? 0}%)
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Mandatory Pending</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#F59E0B] tabular-nums">
            {metrics?.mandatoryPending ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Remaining Work</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
            {formatMinutesHuman(metrics?.remainingWorkMinutes ?? 0)}
          </div>
        </div>
      </div>

      {/* Create Task Form */}
      <Panel
        title="Create Synchronized Task"
        subtitle="Tasks sync across devices, accept Critical/High/Medium/Low priorities, 1–480 min durations, and optional time windows for A* optimization"
      >
        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4">
            <label htmlFor="task-title" className="block text-xs text-[#9CA3AF] mb-1">
              Task Title
            </label>
            <input
              id="task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Complete COA assignment"
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white placeholder:text-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="task-category" className="block text-xs text-[#9CA3AF] mb-1">
              Category
            </label>
            <select
              id="task-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as TaskItem['category'])}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="study">Study</option>
              <option value="programming">Programming</option>
              <option value="assignment">Assignment</option>
              <option value="work">Work</option>
              <option value="daily">Daily</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="task-nature" className="block text-xs text-[#9CA3AF] mb-1">
              Classification
            </label>
            <select
              id="task-nature"
              value={taskNature}
              onChange={(e) => setTaskNature(e.target.value as TaskItem['taskNature'])}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="MANDATORY">Mandatory</option>
              <option value="OPTIONAL">Optional</option>
              <option value="HABIT">Habit</option>
              <option value="CAREER_GOAL">Career Goal</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="task-priority" className="block text-xs text-[#9CA3AF] mb-1">
              Priority
            </label>
            <select
              id="task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskItem['priority'])}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-2.5 py-2 text-sm text-white focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="task-est" className="block text-xs text-[#9CA3AF] mb-1">
              Duration (1–480m)
            </label>
            <input
              id="task-est"
              type="number"
              min={1}
              max={480}
              value={estimatedMinutesStr}
              onChange={(e) => setEstimatedMinutesStr(e.target.value)}
              onBlur={() => setEstimatedMinutesStr(String(clampTaskDuration(estimatedMinutesStr, 45)))}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="md:col-span-12 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#9CA3AF] mr-1">Quick duration:</span>
            {DURATION_CHIPS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setEstimatedMinutesStr(String(m))}
                className={`rounded-md px-2.5 py-1 font-mono text-xs tabular-nums transition-colors ${
                  Number(estimatedMinutesStr) === m
                    ? 'bg-[#3B82F6] text-white'
                    : 'border border-slate-800 bg-[#080B12] text-[#9CA3AF] hover:text-white'
                }`}
              >
                {m}m
              </button>
            ))}
          </div>

          <div className="md:col-span-4">
            <label htmlFor="task-desc" className="block text-xs text-[#9CA3AF] mb-1">
              Notes (optional)
            </label>
            <input
              id="task-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Deliverables or chapters..."
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white placeholder:text-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="task-date" className="block text-xs text-[#9CA3AF] mb-1">
              Target Date
            </label>
            <input
              id="task-date"
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-2.5 py-2 font-mono text-xs text-white focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="task-deadline" className="block text-xs text-[#9CA3AF] mb-1">
              Deadline Time
            </label>
            <input
              id="task-deadline"
              type="time"
              value={deadlineTime}
              onChange={(e) => setDeadlineTime(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-2.5 py-2 font-mono text-xs text-white focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="task-pref-start" className="block text-xs text-[#9CA3AF] mb-1">
              Preferred Window
            </label>
            <div className="flex items-center gap-1">
              <input
                id="task-pref-start"
                type="time"
                aria-label="Preferred start time"
                value={preferredStartTime}
                onChange={(e) => setPreferredStartTime(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-1.5 py-2 font-mono text-xs text-white focus:border-[#3B82F6] focus:outline-none"
              />
              <input
                id="task-pref-end"
                type="time"
                aria-label="Preferred end time"
                value={preferredEndTime}
                onChange={(e) => setPreferredEndTime(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-1.5 py-2 font-mono text-xs text-white focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Add Task</span>
            </button>
          </div>
        </form>
      </Panel>

      {/* Filter Tabs + Search, Priority, Category & Sort Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#111827] p-1 border border-slate-800/80 w-fit">
          {(['today', 'upcoming', 'completed', 'overdue', 'calendar'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                filter === tab ? 'bg-[#3B82F6] text-white' : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#6B7280] absolute left-2.5 top-2.5" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks..."
              aria-label="Search tasks"
              className="w-44 rounded-lg border border-slate-700 bg-[#111827] pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | TaskItem['priority'])}
            aria-label="Filter by priority"
            className="rounded-lg border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs text-white"
          >
            <option value="ALL">All Priorities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | TaskItem['category'])}
            aria-label="Filter by category"
            className="rounded-lg border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs text-white"
          >
            <option value="ALL">All Categories</option>
            <option value="study">Study</option>
            <option value="programming">Programming</option>
            <option value="assignment">Assignment</option>
            <option value="work">Work</option>
            <option value="daily">Daily</option>
          </select>

          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#111827] px-2 py-1">
            <ArrowUpDown className="h-3.5 w-3.5 text-[#9CA3AF]" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'priority' | 'deadline' | 'duration' | 'created')}
              aria-label="Sort tasks"
              className="bg-transparent text-xs text-white focus:outline-none"
            >
              <option value="priority" className="bg-[#111827]">Sort: Priority</option>
              <option value="deadline" className="bg-[#111827]">Sort: Deadline</option>
              <option value="duration" className="bg-[#111827]">Sort: Duration</option>
              <option value="created" className="bg-[#111827]">Sort: Newest</option>
            </select>
          </div>
        </div>
      </div>

      {/* Task List or Calendar Breakdown */}
      {filter === 'calendar' ? (
        <Panel title="Scheduled Dates Overview" subtitle="Tasks grouped by scheduled calendar date">
          {tasks.length === 0 ? (
            <EmptyState
              title="No scheduled tasks"
              description="Add your first task above to populate the calendar."
            />
          ) : (
            <div className="space-y-4">
              {Array.from(new Set(tasks.map((t) => t.scheduledDate)))
                .sort()
                .map((dateStr) => (
                  <div key={dateStr} className="border-b border-slate-800/80 pb-3 last:border-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white mb-2">
                      <Calendar className="h-4 w-4 text-[#3B82F6]" />
                      <span className="font-mono">{dateStr}</span>
                    </div>
                    <ul className="space-y-1.5 pl-6 text-sm">
                      {tasks
                        .filter((t) => t.scheduledDate === dateStr)
                        .map((t) => (
                          <li key={t.id} className="flex items-center justify-between text-[#D1D5DB]">
                            <span className={t.status === 'COMPLETED' ? 'line-through text-[#6B7280]' : ''}>
                              {t.title}
                            </span>
                            <span className="font-mono text-xs text-[#9CA3AF]">
                              {t.priority} · {t.estimatedMinutes}m
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
            </div>
          )}
        </Panel>
      ) : filteredTasks.length === 0 ? (
        <EmptyState
          title={`No ${filter} tasks match`}
          description="Create a task above or adjust search/filter criteria."
        />
      ) : (
        <Panel title="Task Queue" subtitle={`${filteredTasks.length} task(s) shown`}>
          <ul className="divide-y divide-slate-800/80">
            {filteredTasks.map((task) => {
              const isDone = task.status === 'COMPLETED';
              const isEditing = editingId === task.id;
              const focusMin = resolveFocusDurationForTask(task);
              return (
                <li key={task.id} className="py-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onToggleTask(task)}
                        aria-label={isDone ? `Reopen ${task.title}` : `Complete ${task.title}`}
                        className="mt-0.5 shrink-0"
                      >
                        <CheckCircle2
                          className={`h-5 w-5 transition-colors ${
                            isDone ? 'text-[#10B981]' : 'text-[#4B5563] hover:text-[#10B981]'
                          }`}
                        />
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm font-medium ${
                              isDone ? 'line-through text-[#6B7280]' : 'text-[#F9FAFB]'
                            }`}
                          >
                            {task.title}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${priorityBadgeStyle(
                              task.priority
                            )}`}
                          >
                            {task.priority}
                          </span>
                        </div>
                        {task.description && (
                          <p className="mt-0.5 text-xs text-[#9CA3AF]">{task.description}</p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF] font-mono">
                          <span>{task.taskNature}</span>
                          <span aria-hidden="true">·</span>
                          <span>{task.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {task.completedMinutes}/{task.estimatedMinutes}m
                          </span>
                          {(task.preferredStartTime || task.preferredEndTime) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-[#93C5FD]">
                                <Clock className="h-3 w-3" />
                                {task.preferredStartTime || '00:00'}–{task.preferredEndTime || '23:30'}
                              </span>
                            </>
                          )}
                          {task.deadline && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#F59E0B]">
                                Due{' '}
                                {new Date(task.deadline).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isDone && onFocusTask && (
                        <button
                          type="button"
                          onClick={() => onFocusTask(task)}
                          aria-label={`Focus on ${task.title}`}
                          className="inline-flex items-center gap-1 rounded-md border border-blue-500/40 bg-blue-500/10 px-2.5 py-1 font-mono text-xs text-[#93C5FD] hover:bg-blue-500/20 hover:text-white whitespace-nowrap"
                        >
                          <Play className="h-3 w-3" />
                          <span>Focus {focusMin}m</span>
                        </button>
                      )}
                      {isDone && (
                        <button
                          type="button"
                          onClick={() => onToggleTask(task)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-[#9CA3AF] hover:text-white whitespace-nowrap"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reopen</span>
                        </button>
                      )}
                      {!isDone && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTask(task.id, {
                              completedMinutes: Math.min(task.estimatedMinutes, task.completedMinutes + 15),
                            })
                          }
                          className="rounded-md border border-slate-700 px-2.5 py-1 font-mono text-xs text-[#D1D5DB] hover:border-[#3B82F6] whitespace-nowrap"
                        >
                          +15m
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingId(null) : beginEdit(task))}
                        aria-label={`Edit ${task.title}`}
                        className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-slate-800 hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTask(task.id)}
                        aria-label={`Delete ${task.title}`}
                        className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-red-500/10 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="ml-8 grid grid-cols-1 sm:grid-cols-12 gap-2 rounded-lg border border-slate-800 bg-[#080B12] p-3">
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] text-[#9CA3AF] mb-1">Title</label>
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] text-[#9CA3AF] mb-1">Duration (1–480m)</label>
                        <input
                          type="number"
                          min={1}
                          max={480}
                          value={editMinutesStr}
                          onChange={(e) => setEditMinutesStr(e.target.value)}
                          className="w-full rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] text-[#9CA3AF] mb-1">Priority</label>
                        <select
                          value={editPriority}
                          onChange={(e) => setEditPriority(e.target.value as TaskItem['priority'])}
                          className="w-full rounded-md border border-slate-700 bg-[#111827] px-2 py-1.5 text-xs text-white"
                        >
                          <option value="CRITICAL">Critical</option>
                          <option value="HIGH">High</option>
                          <option value="MEDIUM">Medium</option>
                          <option value="LOW">Low</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] text-[#9CA3AF] mb-1">Window Start/End</label>
                        <div className="flex gap-1">
                          <input
                            type="time"
                            value={editPreferredStart}
                            onChange={(e) => setEditPreferredStart(e.target.value)}
                            className="w-full rounded-md border border-slate-700 bg-[#111827] px-1 py-1 font-mono text-[11px] text-white"
                          />
                          <input
                            type="time"
                            value={editPreferredEnd}
                            onChange={(e) => setEditPreferredEnd(e.target.value)}
                            className="w-full rounded-md border border-slate-700 bg-[#111827] px-1 py-1 font-mono text-[11px] text-white"
                          />
                        </div>
                      </div>
                      <div className="sm:col-span-2 flex items-end justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={editSaving}
                          onClick={() => saveEdit(task)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#10B981] px-2.5 py-1.5 text-xs font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1.5 text-xs text-[#9CA3AF] hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </div>
  );
}

export function StudyPlannerPage({
  tasks,
  sessions,
  activeSession,
  remainingSec,
  preselectedTaskId,
  onStartFocus,
  onPauseResumeFocus,
  onCompleteFocus,
}: {
  tasks: TaskItem[];
  sessions: FocusSessionItem[];
  activeSession: FocusSessionItem | null;
  remainingSec: number;
  preselectedTaskId?: string | null;
  onStartFocus: (taskId: string | null, title: string, durationMin: number) => Promise<void>;
  onPauseResumeFocus: (session: FocusSessionItem) => Promise<void>;
  onCompleteFocus: (session: FocusSessionItem, completeTask: boolean) => Promise<void>;
}) {
  const pendingTasks = tasks.filter((t) => t.status !== 'COMPLETED');
  const [selectedTaskId, setSelectedTaskId] = useState<string>(() => {
    const initial =
      (preselectedTaskId ? pendingTasks.find((t) => t.id === preselectedTaskId) : null) ??
      pendingTasks[0] ??
      null;
    return initial?.id || '';
  });
  const [customMinStr, setCustomMinStr] = useState<string>(() => {
    const initial =
      (preselectedTaskId ? pendingTasks.find((t) => t.id === preselectedTaskId) : null) ??
      pendingTasks[0] ??
      null;
    return String(resolveFocusDurationForTask(initial, 25));
  });
  const explicitGeneralRef = useRef(false);

  // Sync when launched from Task Manager's Focus button
  useEffect(() => {
    if (!preselectedTaskId) return;
    const match = pendingTasks.find((t) => t.id === preselectedTaskId);
    if (match) {
      explicitGeneralRef.current = false;
      setSelectedTaskId(match.id);
      setCustomMinStr(String(resolveFocusDurationForTask(match, 25)));
    }
  }, [preselectedTaskId, tasks]);

  // Keep initial selection valid when tasks arrive asynchronously after login
  useEffect(() => {
    if (explicitGeneralRef.current) return;
    if (selectedTaskId && pendingTasks.some((t) => t.id === selectedTaskId)) {
      return;
    }
    const fallbackTask = pendingTasks[0] ?? null;
    if (fallbackTask) {
      setSelectedTaskId(fallbackTask.id);
      setCustomMinStr(String(resolveFocusDurationForTask(fallbackTask, 25)));
    } else if (selectedTaskId) {
      setSelectedTaskId('');
      setCustomMinStr('25');
    }
  }, [pendingTasks, selectedTaskId]);

  const selectedTask = pendingTasks.find((t) => t.id === selectedTaskId) ?? null;
  const customMin = clampFocusDuration(customMinStr, 25);

  const handleTaskSelectionChange = (nextId: string) => {
    setSelectedTaskId(nextId);
    if (!nextId) {
      explicitGeneralRef.current = true;
      setCustomMinStr('25');
      return;
    }
    explicitGeneralRef.current = false;
    const chosen = pendingTasks.find((t) => t.id === nextId) ?? null;
    setCustomMinStr(String(resolveFocusDurationForTask(chosen, 25)));
  };

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;

  return (
    <div className="space-y-6">
      <Panel
        title="Focused Study & Deep Work Session"
        subtitle="Synchronized across devices; custom 1–480 minute durations automatically update your Discipline Score & A* schedule"
      >
        {activeSession ? (
          <div className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 rounded-xl border border-slate-800 bg-[#080B12] p-6">
              <div>
                <div className="text-xs font-mono text-[#10B981]">
                  {activeSession.status} · Planned {activeSession.plannedDurationMin}m
                </div>
                <h3 className="mt-1 text-xl font-bold text-white">{activeSession.title}</h3>
                <div className="mt-3 font-mono text-5xl font-bold tracking-tight text-[#F9FAFB] tabular-nums">
                  {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
                </div>
                {remainingSec === 0 && (
                  <p className="mt-2 text-xs font-medium text-[#10B981]">
                    Planned focus block complete — click Complete Session to record progress.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onPauseResumeFocus(activeSession)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
                >
                  {activeSession.status === 'PAUSED' ? (
                    <>
                      <Play className="h-4 w-4 text-[#10B981]" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-4 w-4 text-[#F59E0B]" />
                      <span>Pause</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onCompleteFocus(activeSession, Boolean(activeSession.taskId))}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-medium text-slate-950 hover:bg-emerald-400"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Complete Session</span>
                </button>

                <button
                  type="button"
                  onClick={() => onCompleteFocus(activeSession, false)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-[#9CA3AF] hover:text-white"
                >
                  <Square className="h-4 w-4" />
                  <span>Stop</span>
                </button>
              </div>
            </div>

            {selectedTask && activeSession.taskId !== selectedTask.id && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-blue-500/30 bg-blue-500/5 px-4 py-3">
                <div className="text-xs text-[#D1D5DB]">
                  Queued from Task Manager:{' '}
                  <span className="font-semibold text-white">{selectedTask.title}</span>{' '}
                  <span className="font-mono text-[#93C5FD]">({customMin}m)</span>
                </div>
                <button
                  type="button"
                  onClick={() => onStartFocus(selectedTask.id, selectedTask.title, customMin)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Switch &amp; Start {customMin}m Focus</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="focus-task-select" className="block text-xs text-[#9CA3AF] mb-1">
                  Target Task
                </label>
                <select
                  id="focus-task-select"
                  value={selectedTaskId}
                  onChange={(e) => handleTaskSelectionChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
                >
                  <option value="">General Deep Study Block</option>
                  {pendingTasks.map((t) => {
                    const rem = getTaskRemainingMinutes(t);
                    return (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.priority} · {rem}m left of {t.estimatedMinutes}m)
                      </option>
                    );
                  })}
                </select>
                {selectedTask && (
                  <p className="mt-1.5 text-xs text-[#9CA3AF] font-mono">
                    Task duration: {getTaskRemainingMinutes(selectedTask)}m remaining / {selectedTask.estimatedMinutes}m planned
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="focus-custom-min" className="block text-xs text-[#9CA3AF] mb-1">
                  Duration (minutes, 1–480)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {DURATION_CHIPS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setCustomMinStr(String(m))}
                      className={`rounded-lg px-3 py-2 font-mono text-xs tabular-nums ${
                        customMin === m
                          ? 'bg-[#3B82F6] text-white'
                          : 'border border-slate-700 text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                  <input
                    id="focus-custom-min"
                    type="number"
                    min={1}
                    max={480}
                    value={customMinStr}
                    onChange={(e) => setCustomMinStr(e.target.value)}
                    onBlur={() => setCustomMinStr(String(clampFocusDuration(customMinStr, 25)))}
                    className="w-20 rounded-lg border border-slate-700 bg-[#080B12] px-2.5 py-2 font-mono text-xs text-white"
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onStartFocus(
                  selectedTask?.id ?? null,
                  selectedTask?.title || 'Focused Study Session',
                  customMin
                );
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500"
            >
              <Play className="h-4 w-4" />
              <span>Start {customMin}m Focus Session</span>
            </button>
          </div>
        )}
      </Panel>

      <Panel title="Focus Session History" subtitle="Recorded sessions synchronized across your account">
        {sessions.length === 0 ? (
          <EmptyState
            title="No focus sessions recorded yet"
            description="Start a focus timer above to log productive deep-work intervals."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs text-[#9CA3AF]">
                <tr>
                  <th className="py-2 pr-4 font-medium">Session</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium text-right">Planned</th>
                  <th className="py-2 font-medium text-right">Started</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {sessions.slice(0, 15).map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-4 font-medium text-[#F9FAFB]">{s.title}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-[#9CA3AF]">{s.status}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#D1D5DB]">
                      {s.plannedDurationMin}m
                    </td>
                    <td className="py-2.5 text-right font-mono text-xs text-[#9CA3AF]">
                      {new Date(s.startedAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
