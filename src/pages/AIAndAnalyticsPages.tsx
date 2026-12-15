import { useEffect, useState } from 'react';
import { Bot, Cpu, Download, Network, Send } from 'lucide-react';
import { ChartCanvas } from '../components/common/ChartCanvas';
import { EmptyState, Panel } from '../components/common/States';
import { apiRequest } from '../services/api';
import type {
  AOStarResultPayload,
  AStarResultPayload,
  DisciplineResult,
} from '../types/focustrace';
import { formatMinutesHuman, parseHHMMToMinutes } from '../utils/calculations';

export function AStarOptimizerPage({
  result,
  sleepWindowStart,
  onRunAStar,
}: {
  result: AStarResultPayload | null;
  sleepWindowStart?: string | null;
  onRunAStar: (params?: { currentTimeMin?: number; sleepStartMin?: number }) => Promise<void>;
}) {
  const defaultSleepMin = parseHHMMToMinutes(sleepWindowStart) ?? 23 * 60 + 30;
  const [useLiveCurrentTime, setUseLiveCurrentTime] = useState(true);
  const [startHour, setStartHour] = useState(() => new Date().getHours());
  const [sleepHour, setSleepHour] = useState(() => Math.floor(defaultSleepMin / 60));
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const parsed = parseHHMMToMinutes(sleepWindowStart);
    if (parsed !== null) {
      setSleepHour(Math.floor(parsed / 60));
    }
  }, [sleepWindowStart]);

  const handleRun = async () => {
    setRunning(true);
    try {
      const sleepMin =
        !useLiveCurrentTime || sleepHour !== Math.floor(defaultSleepMin / 60)
          ? sleepHour * 60 + (defaultSleepMin % 60)
          : undefined;
      await onRunAStar({
        ...(useLiveCurrentTime ? {} : { currentTimeMin: startHour * 60 }),
        ...(sleepMin !== undefined ? { sleepStartMin: sleepMin } : {}),
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <Panel
        title="A* Search Daily Schedule Optimizer"
        subtitle="Real Python A* Search (f(n) = g(n) + h(n)) over task priorities, prerequisites, deadlines, and sleep bounds — updates automatically as tasks change"
        action={
          <button
            type="button"
            disabled={running}
            onClick={handleRun}
            className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
          >
            <Cpu className="h-4 w-4" />
            <span>{running ? 'Running Python A*...' : 'Re-run A* Search'}</span>
          </button>
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-[#D1D5DB] cursor-pointer">
            <input
              type="checkbox"
              checked={useLiveCurrentTime}
              onChange={(e) => setUseLiveCurrentTime(e.target.checked)}
              className="rounded border-slate-700 bg-[#080B12] text-[#3B82F6]"
            />
            <span>Use current local time &amp; profile sleep cutoff ({sleepWindowStart || '23:30'})</span>
          </label>
        </div>

        {!useLiveCurrentTime && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
            <div>
              <label htmlFor="astar-start" className="block text-xs text-[#9CA3AF] mb-1">
                Planning Start Hour (0–23)
              </label>
              <input
                id="astar-start"
                type="number"
                min={0}
                max={23}
                value={startHour}
                onChange={(e) => setStartHour(Math.min(23, Math.max(0, Number(e.target.value) || 0)))}
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="astar-sleep" className="block text-xs text-[#9CA3AF] mb-1">
                Sleep Cutoff Hour (0–23)
              </label>
              <input
                id="astar-sleep"
                type="number"
                min={0}
                max={23}
                value={sleepHour}
                onChange={(e) => setSleepHour(Math.min(23, Math.max(0, Number(e.target.value) || 23)))}
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
              />
            </div>
          </div>
        )}

        {!result ? (
          <EmptyState
            title="Run A* Search to optimize today's schedule"
            description="Python A* evaluates task dependencies, deadlines, and available capacity before sleep."
          />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-slate-800 bg-[#080B12] p-4">
              <div>
                <div className="text-xs text-[#9CA3AF]">Feasibility</div>
                <div className={`mt-1 font-mono text-base font-semibold ${result.feasible ? 'text-[#10B981]' : 'text-[#F59E0B]'}`}>
                  {result.feasible ? 'Feasible Today' : 'Revised Plan'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Search Cost f(n)</div>
                <div className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
                  {result.fCost} (g={result.gCost} + h={result.hCost})
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">States Expanded</div>
                <div className="mt-1 font-mono text-base font-semibold text-[#3B82F6] tabular-nums">
                  {result.nodesExpanded}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Workload vs Available</div>
                <div className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
                  {formatMinutesHuman(result.totalWorkloadMin ?? result.estimatedCompletionMin ?? 0)} / {formatMinutesHuman(result.availableMinutes ?? 0)}
                </div>
              </div>
            </div>

            <p className="text-sm text-[#D1D5DB]">{result.explanation}</p>

            {(result.deadlineWarnings ?? []).length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs text-amber-200 space-y-1">
                {(result.deadlineWarnings ?? []).map((w, idx) => (
                  <div key={idx}>{w}</div>
                ))}
              </div>
            )}

            <div>
              <h3 className="text-sm font-semibold text-white mb-2">Optimized Time Slots</h3>
              {(result.scheduledSlots ?? result.recommendedSequence ?? []).length === 0 ? (
                <p className="text-xs text-[#9CA3AF]">No tasks fit within the selected window.</p>
              ) : (
                <ul className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#080B12]">
                  {(result.scheduledSlots ?? result.recommendedSequence ?? []).map((slot, i) => (
                    <li key={slot.taskId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                      <div>
                        <span className="font-mono text-xs text-[#3B82F6] mr-2">0{i + 1}.</span>
                        <span className="font-medium text-white">{slot.title}</span>
                        <span className="ml-2 font-mono text-xs text-[#9CA3AF]">
                          {slot.priority} · {slot.taskNature}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-[#10B981] tabular-nums">
                        {slot.startTime} – {slot.endTime} ({slot.durationMin}m)
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {(result.deferredTasks ?? []).length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-[#F59E0B] mb-2">
                  Rescheduled to Tomorrow (Capacity Protection)
                </h3>
                <ul className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#080B12]">
                  {(result.deferredTasks ?? []).map((dt) => (
                    <li key={dt.taskId} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                      <span className="text-[#D1D5DB]">{dt.title} ({dt.durationMin}m)</span>
                      <span className="text-[#9CA3AF]">{dt.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}

export function AOStarPlannerPage({
  result,
  onRunAOStar,
}: {
  result: AOStarResultPayload | null;
  onRunAOStar: (strictnessLevel?: number) => Promise<void>;
}) {
  const [strictness, setStrictness] = useState(2);
  const [running, setRunning] = useState(false);

  const handleRun = async () => {
    setRunning(true);
    try {
      await onRunAOStar(strictness);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <Panel
        title="AO* Search Intervention Strategy Planner"
        subtitle="Actual Python AO* AND-OR graph search over intervention actions A–J"
        action={
          <button
            type="button"
            disabled={running}
            onClick={handleRun}
            className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-50 whitespace-nowrap"
          >
            <Network className="h-4 w-4" />
            <span>{running ? 'Solving AND-OR Graph...' : 'Execute AO* Search'}</span>
          </button>
        }
      >
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#9CA3AF] mr-2">Evaluate with Strictness:</span>
          {[
            { level: 1, label: 'Level 1: Gentle' },
            { level: 2, label: 'Level 2: Moderate' },
            { level: 3, label: 'Level 3: Strict' },
            { level: 4, label: 'Level 4: Deep Focus' },
          ].map((opt) => (
            <button
              key={opt.level}
              type="button"
              onClick={() => setStrictness(opt.level)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                strictness === opt.level
                  ? 'bg-[#8B5CF6] text-white'
                  : 'border border-slate-700 text-[#9CA3AF] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {!result ? (
          <EmptyState
            title="Run AO* Search to compute optimal intervention graph"
            description="Evaluates OR strategy alternatives and AND action bundles via backward cost propagation."
          />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-slate-800 bg-[#080B12] p-4">
              <div>
                <div className="text-xs text-[#9CA3AF]">Chosen Strategy</div>
                <div className="mt-1 text-sm font-semibold text-white">{result.chosenStrategy}</div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Graph Cost</div>
                <div className="mt-1 font-mono text-base font-semibold text-[#8B5CF6] tabular-nums">
                  {result.totalCost}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Net Utility</div>
                <div className="mt-1 font-mono text-base font-semibold text-[#10B981] tabular-nums">
                  +{result.netUtility}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">AO* Passes</div>
                <div className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
                  {result.iterations} ({result.solved ? 'SOLVED' : 'PARTIAL'})
                </div>
              </div>
            </div>

            <p className="text-sm text-[#D1D5DB]">{result.explanation}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <h3 className="text-sm font-semibold text-white mb-2">Selected Action Bundle</h3>
                <ul className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#080B12]">
                  {(result.actionDetails ?? []).map((act) => (
                    <li key={act.code} className="flex items-center justify-between px-4 py-2.5 text-xs">
                      <span className="text-white">
                        <span className="font-mono text-[#8B5CF6] mr-2">[{act.code}]</span>
                        {act.name}
                      </span>
                      <span className="font-mono text-[#9CA3AF]">
                        cost {act.baseCost} · gain {act.baseBenefit}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-white mb-2">OR Branch Comparison</h3>
                {(result.alternatives ?? []).length === 0 ? (
                  <p className="rounded-lg border border-slate-800 bg-[#080B12] px-4 py-3 text-xs text-[#9CA3AF]">
                    Click Execute AO* Search to compare all 5 live AND-OR strategy branches.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#080B12]">
                    {(result.alternatives ?? []).map((alt) => (
                      <li key={alt.branchId} className="flex items-center justify-between px-4 py-2.5 text-xs">
                        <span className={alt.selected ? 'font-semibold text-[#10B981]' : 'text-[#9CA3AF]'}>
                          {alt.strategyName} {alt.selected ? '(Selected)' : ''}
                        </span>
                        <span className="font-mono tabular-nums text-[#D1D5DB]">
                          cost {alt.totalCost}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}

export function ProductivityAssistantPage({
  discipline,
}: {
  discipline: DisciplineResult | null;
}) {
  const [summary, setSummary] = useState<{
    suggestions: string[];
    topDistractions: Array<{ name: string; minutes: number }>;
    latestAstar?: { recommendedTaskTitle: string; explanation: string } | null;
    latestAostar?: { selectedActions: string[]; explanation: string } | null;
  } | null>(null);
  const [question, setQuestion] = useState('');
  const [chatHistory, setChatHistory] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSummary = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<typeof summary>('/api/assistant/summary');
      setSummary(data);
    } finally {
      setLoading(false);
    }
  };

  const askGemini = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    const q = question.trim();
    setQuestion('');
    setErrorMsg(null);
    setChatHistory((prev) => [...prev, { role: 'user', text: q }]);
    setLoading(true);
    try {
      const res = await apiRequest<{ reply: string }>('/api/assistant/ask', {
        method: 'POST',
        body: { question: q },
      });
      setChatHistory((prev) => [...prev, { role: 'assistant', text: res.reply }]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Assistant request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Deterministic Productivity Analysis"
        subtitle="Grounded in verified tasks, screen time, routine records, A* schedules, and AO* strategies"
        action={
          <button
            type="button"
            onClick={loadSummary}
            className="rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
          >
            Generate Daily Review
          </button>
        }
      >
        {summary ? (
          <div className="space-y-4">
            <ul className="space-y-2 text-sm text-[#E5E7EB]">
              {summary.suggestions.map((s, i) => (
                <li key={i} className="rounded-lg border border-slate-800 bg-[#080B12] px-4 py-3">
                  {s}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-[#9CA3AF]">
            Current Discipline Score: <span className="font-mono text-white">{discipline?.disciplineScore ?? 0}/100</span>. Click Generate Daily Review for a deterministic breakdown.
          </p>
        )}
      </Panel>

      <Panel
        title="Conversational Productivity Coach (Gemini)"
        subtitle="Explains your real FocusTrace metrics and A*/AO* outputs without fabricating records"
      >
        <div className="space-y-3 mb-4 max-h-72 overflow-y-auto">
          {chatHistory.length === 0 ? (
            <p className="text-xs text-[#9CA3AF]">
              Ask a question like: &ldquo;Why should I start my highest priority task before checking YouTube?&rdquo;
            </p>
          ) : (
            chatHistory.map((m, i) => (
              <div
                key={i}
                className={`rounded-lg px-4 py-3 text-sm ${
                  m.role === 'user'
                    ? 'bg-[#3B82F6]/15 text-white ml-8'
                    : 'border border-slate-800 bg-[#080B12] text-[#D1D5DB] mr-8'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs text-[#9CA3AF] mb-1">
                  {m.role === 'assistant' && <Bot className="h-3.5 w-3.5 text-[#3B82F6]" />}
                  <span>{m.role === 'user' ? 'You' : 'FocusTrace Coach'}</span>
                </div>
                <p className="whitespace-pre-wrap">{m.text}</p>
              </div>
            ))
          )}
        </div>

        {errorMsg && (
          <p className="mb-3 text-xs text-[#F59E0B]">{errorMsg}</p>
        )}

        <form onSubmit={askGemini} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about your schedule, tasks, or discipline trends..."
            className="flex-1 rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>Ask</span>
          </button>
        </form>
      </Panel>
    </div>
  );
}

export function DisciplineScorePage({
  today,
  weeklyAverage,
  monthlyAverage,
  history,
}: {
  today: DisciplineResult | null;
  weeklyAverage: number;
  monthlyAverage: number;
  history: Array<{ dateKey: string; disciplineScore: number }>;
}) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="text-xs text-[#9CA3AF]">Today&apos;s Discipline Score</div>
          <div className="mt-2 font-mono text-4xl font-bold text-white tabular-nums">
            {today ? today.disciplineScore.toFixed(1) : '0.0'}
          </div>
          <div className="mt-2 font-mono text-xs text-[#9CA3AF]">
            Formula: DS = 0.35P + 0.25R + 0.20S + 0.20W
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="text-xs text-[#9CA3AF]">7-Day Average</div>
          <div className="mt-2 font-mono text-4xl font-bold text-[#3B82F6] tabular-nums">
            {weeklyAverage.toFixed(1)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="text-xs text-[#9CA3AF]">30-Day Average</div>
          <div className="mt-2 font-mono text-4xl font-bold text-[#10B981] tabular-nums">
            {monthlyAverage.toFixed(1)}
          </div>
        </div>
      </div>

      {today && (
        <Panel
          title="Component Contributions"
          subtitle="Project-defined productivity indicator (not a medical or psychological assessment)"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Productivity (P · 35%)', score: today.productivityScore, contrib: today.contributions.productivity },
              { label: 'Distraction Control (R · 25%)', score: today.distractionControlScore, contrib: today.contributions.distractionControl },
              { label: 'Sleep Consistency (S · 20%)', score: today.sleepConsistencyScore, contrib: today.contributions.sleepConsistency },
              { label: 'Wake-up Discipline (W · 20%)', score: today.wakeupDisciplineScore, contrib: today.contributions.wakeupDiscipline },
            ].map((c) => (
              <div key={c.label} className="rounded-lg border border-slate-800 bg-[#080B12] p-4">
                <div className="text-xs text-[#9CA3AF]">{c.label}</div>
                <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                  {c.score} <span className="text-xs text-[#9CA3AF]">/ 100</span>
                </div>
                <div className="mt-1 font-mono text-xs text-[#10B981]">
                  +{c.contrib} weighted pts
                </div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-[#9CA3AF]">{today.policyNote}</p>
        </Panel>
      )}

      <Panel title="Score History" subtitle="Daily Discipline Score progression">
        <ChartCanvas
          type="line"
          ariaLabel="Discipline score history chart"
          height={220}
          data={{
            labels: history.length > 0 ? history.map((h) => h.dateKey.slice(5)) : ['Today'],
            datasets: [
              {
                label: 'Discipline Score',
                data: history.length > 0 ? history.map((h) => h.disciplineScore) : [today?.disciplineScore ?? 0],
                borderColor: '#3B82F6',
                backgroundColor: 'rgba(59, 130, 246, 0.14)',
                fill: true,
                tension: 0.3,
              },
            ],
          }}
        />
      </Panel>
    </div>
  );
}

export function ReportsAnalyticsPage() {
  const [report, setReport] = useState<{
    dateKey: string;
    taskMetrics: { totalTasks: number; completedTasks: number; pendingTasks: number; completionPercentage: number };
    activitySummary: { productiveMin: number; distractionMin: number; totalRecords: number };
    interventionAnalytics: {
      totalAttempts: number;
      remindersAccepted: number;
      tasksCompletedAfterReminder: number;
      acceptanceRate: number;
    };
    focusAnalytics: { totalSessions: number; completedSessions: number; focusCompletionRate: number };
  } | null>(null);

  const loadReport = async () => {
    const data = await apiRequest<NonNullable<typeof report>>('/api/reports');
    setReport(data);
  };

  const downloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `focustrace-report-${report.dateKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Productivity & Intervention Analytics"
        subtitle="Deterministic task completion, intervention response, and focus session telemetry"
        action={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={loadReport}
              className="rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
            >
              Refresh Report
            </button>
            {report && (
              <button
                type="button"
                onClick={downloadJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-white hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export JSON</span>
              </button>
            )}
          </div>
        }
      >
        {!report ? (
          <EmptyState
            title="Generate live analytics report"
            description="Computes real intervention acceptance rates, focus completion rates, and task metrics from SQLite."
            actionLabel="Load Analytics Report"
            onAction={loadReport}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg border border-slate-800 bg-[#080B12] p-4">
              <div className="text-xs text-[#9CA3AF]">Task Completion</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#10B981] tabular-nums">
                {report.taskMetrics.completionPercentage}%
              </div>
              <div className="mt-1 text-xs text-[#9CA3AF]">
                {report.taskMetrics.completedTasks} / {report.taskMetrics.totalTasks} tasks
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#080B12] p-4">
              <div className="text-xs text-[#9CA3AF]">Intervention Attempts</div>
              <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                {report.interventionAnalytics.totalAttempts}
              </div>
              <div className="mt-1 text-xs text-[#9CA3AF]">
                {report.interventionAnalytics.acceptanceRate}% constructive response
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#080B12] p-4">
              <div className="text-xs text-[#9CA3AF]">Tasks Finished After Guard</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#3B82F6] tabular-nums">
                {report.interventionAnalytics.tasksCompletedAfterReminder}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#080B12] p-4">
              <div className="text-xs text-[#9CA3AF]">Focus Session Completion</div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#8B5CF6] tabular-nums">
                {report.focusAnalytics.focusCompletionRate}%
              </div>
              <div className="mt-1 text-xs text-[#9CA3AF]">
                {report.focusAnalytics.completedSessions} / {report.focusAnalytics.totalSessions} sessions
              </div>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
