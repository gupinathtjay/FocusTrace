import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Lock, Play, ShieldAlert, X } from 'lucide-react';
import type { InterventionPayload } from '../../types/focustrace';
import { formatMinutesHuman } from '../../utils/calculations';
import { clampFocusDuration } from '../../utils/taskScheduling';

export function InterventionModal({
  data,
  onClose,
  onAction,
  onStartFocus,
  onViewPendingTasks,
}: {
  data: InterventionPayload | null;
  onClose: () => void;
  onAction: (
    interventionId: string,
    action: 'COMPLETE_TASK' | 'START_FOCUS' | 'VIEW_TASKS' | 'SNOOZE' | 'DISMISS' | 'CONTINUE' | 'TEMP_BLOCK',
    extra?: { snoozeMinutes?: number; blockMinutes?: number }
  ) => Promise<void>;
  onStartFocus: (taskId: string | null, title: string, durationMin: number, interventionId?: string) => Promise<void>;
  onViewPendingTasks: () => void;
}) {
  const [focusDuration, setFocusDuration] = useState<number>(25);
  const [lang, setLang] = useState<'en' | 'bn'>('en');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    const targetDur =
      data.astar?.suggestedSessionMin ||
      data.recommendedTask?.remainingMinutes ||
      data.recommendedTask?.estimatedMinutes ||
      25;
    setFocusDuration(clampFocusDuration(targetDur, 25));
    setLang(data.quote?.language === 'bn' ? 'bn' : 'en');
  }, [
    data?.interventionId,
    data?.astar?.suggestedSessionMin,
    data?.recommendedTask?.remainingMinutes,
    data?.recommendedTask?.estimatedMinutes,
    data?.quote?.language,
  ]);

  if (!data) return null;

  const handleAction = async (
    action: 'COMPLETE_TASK' | 'START_FOCUS' | 'VIEW_TASKS' | 'SNOOZE' | 'DISMISS' | 'CONTINUE' | 'TEMP_BLOCK'
  ) => {
    setBusy(true);
    try {
      if (data.interventionId) {
        await onAction(data.interventionId, action, {
          snoozeMinutes: data.snoozeDurationMin ?? 10,
          blockMinutes: data.blockDurationMin ?? 25,
        });
      }
      if (action === 'START_FOCUS') {
        await onStartFocus(
          data.recommendedTask?.id ?? null,
          data.recommendedTask?.title || `Focus before ${data.appName}`,
          focusDuration,
          data.interventionId
        );
      } else if (action === 'VIEW_TASKS') {
        onViewPendingTasks();
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  if (data.blocked) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Application temporarily blocked"
      >
        <div className="w-full max-w-lg rounded-xl border border-amber-500/40 bg-[#111827] p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2.5 text-amber-400">
              <Lock className="h-5 w-5" />
              <h2 className="text-lg font-semibold text-white">
                {data.appName} is Temporarily Blocked
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close intervention dialog"
              className="rounded-lg p-1.5 text-[#9CA3AF] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <p className="mt-3 text-sm text-[#D1D5DB]">
            {data.reason === 'WEBSITE_LIMIT_EXCEEDED' && data.websiteLimitInfo
              ? `Daily usage limit reached on ${data.websiteLimitInfo.domain} (${data.websiteLimitInfo.usedTodayMin}m / ${data.websiteLimitInfo.dailyLimitMin}m). Strict block is protecting your remaining tasks.`
              : (
                <>
                  FocusTrace active temporary block is protecting your study window until{' '}
                  <span className="font-mono text-white">
                    {data.blockedUntil ? new Date(data.blockedUntil).toLocaleTimeString() : 'session end'}
                  </span>
                  .
                </>
              )}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                onViewPendingTasks();
                onClose();
              }}
              className="rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
            >
              Return to Pending Tasks
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-[#D1D5DB] hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    );
  }

  const metrics = data.metrics;
  const quoteText = lang === 'bn' ? data.quote?.textBn || data.quote?.text : data.quote?.textEn || data.quote?.text;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="FocusTrace Priority Intervention"
    >
      <div className="w-full max-w-2xl rounded-xl border border-slate-700/80 bg-[#111827] p-6 my-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF] font-mono">
              <span className="font-semibold text-[#3B82F6]">FocusTrace</span>
              <span aria-hidden="true">·</span>
              <span>{data.currentTime}</span>
              <span aria-hidden="true">·</span>
              <span>{data.timeframe.replace('_', ' ')}</span>
              <span aria-hidden="true">·</span>
              <span>Level {data.strictnessLevel ?? 2}</span>
              {data.interventionMode && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    data.interventionMode === 'STRICT'
                      ? 'bg-red-500/20 text-red-300'
                      : data.interventionMode === 'FOCUS'
                      ? 'bg-violet-500/20 text-violet-300'
                      : data.interventionMode === 'TIMED_ACCESS'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-blue-500/20 text-blue-300'
                  }`}
                >
                  {data.interventionMode.replace('_', ' ')} MODE
                </span>
              )}
            </div>
            <h2 className="mt-1.5 text-xl font-bold text-[#F9FAFB]">
              Your daily priorities are not complete yet — {data.appName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close intervention dialog"
            className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {data.websiteLimitInfo && (
          <div
            className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs ${
              data.websiteLimitInfo.exceeded
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                : 'border-slate-800 bg-[#080B12] text-[#D1D5DB]'
            }`}
          >
            Website budget for <span className="font-mono font-semibold text-white">{data.websiteLimitInfo.domain}</span>:{' '}
            <span className="font-mono">{data.websiteLimitInfo.usedTodayMin}m / {data.websiteLimitInfo.dailyLimitMin}m</span> today
            {data.websiteLimitInfo.exceeded
              ? ' — daily limit exceeded.'
              : ` · Timed access window: ${data.websiteLimitInfo.timedAccessMin}m`}
          </div>
        )}

        {/* Deterministic Pending Metrics */}
        {metrics && (
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-slate-800 bg-[#080B12] p-3.5">
            <div>
              <div className="text-xs text-[#9CA3AF]">Pending Tasks</div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-white tabular-nums">
                {metrics.pendingTasks}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#9CA3AF]">Remaining Work</div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-[#F59E0B] tabular-nums">
                {formatMinutesHuman(metrics.remainingWorkMinutes)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#9CA3AF]">Completion</div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-[#10B981] tabular-nums">
                {metrics.completionPercentage}%
              </div>
            </div>
            <div>
              <div className="text-xs text-[#9CA3AF]">Closest Deadline</div>
              <div className="mt-0.5 font-mono text-sm font-medium text-white truncate">
                {metrics.closestDeadlineTask
                  ? metrics.closestDeadlineTask.minutesUntil < 0
                    ? `Overdue ${Math.abs(metrics.closestDeadlineTask.minutesUntil)}m`
                    : `In ${formatMinutesHuman(metrics.closestDeadlineTask.minutesUntil)}`
                  : 'None today'}
              </div>
            </div>
          </div>
        )}

        {/* Contextual Quotation */}
        {data.quote && (
          <div className="mt-4 rounded-lg border border-slate-800 bg-[#0B0F19] p-4">
            <div className="flex items-center justify-between gap-2 text-xs text-[#9CA3AF]">
              <span>
                {data.quote.category} · {data.quote.code}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`px-2 py-0.5 rounded text-xs ${
                    lang === 'en' ? 'bg-[#3B82F6] text-white' : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang('bn')}
                  className={`px-2 py-0.5 rounded text-xs ${
                    lang === 'bn' ? 'bg-[#3B82F6] text-white' : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  BN
                </button>
              </div>
            </div>
            <blockquote className="mt-2 text-base font-medium leading-relaxed text-[#F9FAFB]">
              “{quoteText}”
            </blockquote>
          </div>
        )}

        {/* A* Recommended Next Task & AO* Strategy */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg border border-slate-800 bg-[#0B0F19] p-3.5">
            <div className="text-xs font-medium text-[#3B82F6]">A* Recommended Next Action</div>
            {data.recommendedTask ? (
              <>
                <div className="mt-1 text-sm font-semibold text-white">
                  {data.recommendedTask.title}
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs text-[#9CA3AF] font-mono">
                  <span>{data.recommendedTask.priority} priority</span>
                  <span aria-hidden="true">·</span>
                  <span>Est. {data.recommendedTask.remainingMinutes}m</span>
                </div>
              </>
            ) : (
              <p className="mt-1 text-xs text-[#9CA3AF]">No recommended task returned.</p>
            )}
            {data.astar && !data.astar.feasible && (
              <p className="mt-2 text-xs text-[#F59E0B]">
                Workload exceeds remaining day; A* prepared a realistic revised schedule.
              </p>
            )}
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0B0F19] p-3.5">
            <div className="text-xs font-medium text-[#8B5CF6]">AO* Selected Strategy</div>
            {data.aostar ? (
              <>
                <div className="mt-1 text-sm font-semibold text-white">
                  {data.aostar.chosenStrategy}
                </div>
                <div className="mt-1 text-xs text-[#9CA3AF]">
                  Actions: {data.aostar.selectedActions.join(', ')} · Cost {data.aostar.totalCost}
                </div>
              </>
            ) : (
              <p className="mt-1 text-xs text-[#9CA3AF]">Evaluating strategy graph...</p>
            )}
          </div>
        </div>

        {/* Focus Session Duration Selector */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#9CA3AF]">Focus timer:</span>
            {[15, 25, 45, 60].map((min) => (
              <button
                key={min}
                type="button"
                onClick={() => setFocusDuration(min)}
                className={`rounded-md px-2.5 py-1 font-mono text-xs tabular-nums transition-colors ${
                  focusDuration === min
                    ? 'bg-[#3B82F6] text-white'
                    : 'border border-slate-800 text-[#9CA3AF] hover:text-white'
                }`}
              >
                {min}m
              </button>
            ))}
            <input
              type="number"
              aria-label="Custom focus duration minutes"
              min={5}
              max={480}
              value={focusDuration}
              onChange={(e) => setFocusDuration(clampFocusDuration(e.target.value, 25))}
              className="w-16 rounded-md border border-slate-800 bg-[#080B12] px-2 py-1 font-mono text-xs text-white"
            />
          </div>
        </div>

        {/* All 6 Required Intervention Actions */}
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction('START_FOCUS')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-4 w-4" />
            <span>Start Focus Session ({focusDuration}m)</span>
          </button>

          {data.recommendedTask && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleAction('COMPLETE_TASK')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Mark Task Complete</span>
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction('VIEW_TASKS')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-sm text-[#E5E7EB] hover:bg-slate-800 whitespace-nowrap"
          >
            <span>View Pending Tasks</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction('SNOOZE')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-sm text-[#D1D5DB] hover:bg-slate-800 whitespace-nowrap"
          >
            <Clock className="h-4 w-4" />
            <span>
              {data.websiteLimitInfo && !data.websiteLimitInfo.strictBlock
                ? `Timed Access (${data.websiteLimitInfo.timedAccessMin}m)`
                : `Snooze (${data.snoozeDurationMin ?? 10}m)`}
            </span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction('TEMP_BLOCK')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 px-3.5 py-2 text-sm text-amber-300 hover:bg-amber-500/10 whitespace-nowrap"
          >
            <ShieldAlert className="h-4 w-4" />
            <span>Block {data.appName} ({data.blockDurationMin ?? 25}m)</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction('DISMISS')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-sm text-[#9CA3AF] hover:bg-slate-800 hover:text-white whitespace-nowrap"
          >
            <X className="h-4 w-4" />
            <span>Dismiss</span>
          </button>

          {(data.allowEmergencyOverride ?? true) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleAction('CONTINUE')}
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm text-[#9CA3AF] hover:text-white whitespace-nowrap"
            >
              <span>Continue Anyway</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
