import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  GitBranch,
  Network,
  RefreshCw,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { ChartCanvas } from '../components/common/ChartCanvas';
import { EmptyState, Panel } from '../components/common/States';
import { apiRequest } from '../services/api';
import type {
  AOStarResultPayload,
  AStarResultPayload,
  DisciplineResult,
} from '../types/focustrace';
import { formatMinutesHuman, parseHHMMToMinutes } from '../utils/calculations';

const PRIORITY_BADGE_CLASS: Record<string, string> = {
  CRITICAL: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  HIGH: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  MEDIUM: 'border-blue-500/40 bg-blue-500/15 text-blue-300',
  LOW: 'border-slate-700 bg-slate-800/70 text-slate-300',
};

export function AStarOptimizerPage({
  result,
  sleepWindowStart,
  onRunAStar,
}: {
  result: AStarResultPayload | null;
  sleepWindowStart?: string | null;
  onRunAStar: (params?: {
    currentTimeMin?: number;
    sleepStartMin?: number;
    allowEmergencyExtension?: boolean;
  }) => Promise<void>;
}) {
  const defaultSleepMin = parseHHMMToMinutes(sleepWindowStart) ?? 23 * 60 + 30;
  const [useLiveCurrentTime, setUseLiveCurrentTime] = useState(true);
  const [startHour, setStartHour] = useState(() => new Date().getHours());
  const [sleepHour, setSleepHour] = useState(() => Math.floor(defaultSleepMin / 60));
  const [allowEmergencyExtension, setAllowEmergencyExtension] = useState(false);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const parsed = parseHHMMToMinutes(sleepWindowStart);
    if (parsed !== null) {
      setSleepHour(Math.floor(parsed / 60));
    }
  }, [sleepWindowStart]);

  const handleRun = async () => {
    setRunning(true);
    setErrorMsg(null);
    try {
      const sleepMin =
        !useLiveCurrentTime || sleepHour !== Math.floor(defaultSleepMin / 60)
          ? sleepHour * 60 + (defaultSleepMin % 60)
          : undefined;
      await onRunAStar({
        ...(useLiveCurrentTime ? {} : { currentTimeMin: startHour * 60 }),
        ...(sleepMin !== undefined ? { sleepStartMin: sleepMin } : {}),
        allowEmergencyExtension,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to execute Python A* planner.');
    } finally {
      setRunning(false);
    }
  };

  const rankings = result?.priorityRankings ?? result?.scheduledSlots ?? result?.recommendedSequence ?? [];

  return (
    <div className="space-y-6">
      <Panel
        title="A* Search Daily Schedule Optimizer"
        subtitle="Real Python A* Search (f(n) = g(n) + h(n)) over CRITICAL–LOW priorities, preferred windows, prerequisites, deadlines, and sleep bounds"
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
        <div className="mb-4 flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-xs text-[#D1D5DB] cursor-pointer">
            <input
              type="checkbox"
              checked={useLiveCurrentTime}
              onChange={(e) => setUseLiveCurrentTime(e.target.checked)}
              className="rounded border-slate-700 bg-[#080B12] text-[#3B82F6]"
            />
            <span>Use current local time &amp; profile sleep cutoff ({sleepWindowStart || '23:30'})</span>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-[#9CA3AF] cursor-pointer">
            <input
              type="checkbox"
              checked={allowEmergencyExtension}
              onChange={(e) => setAllowEmergencyExtension(e.target.checked)}
              className="rounded border-slate-700 bg-[#080B12] text-[#3B82F6]"
            />
            <span>Allow 30m emergency window if past sleep</span>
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

        {errorMsg && (
          <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {result?.outdated && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span>Tasks changed since this schedule was computed. Re-run A* Search to refresh slots.</span>
            </span>
            <button
              type="button"
              onClick={handleRun}
              className="rounded-md bg-amber-500/20 px-3 py-1 font-medium text-amber-100 hover:bg-amber-500/30"
            >
              Refresh A*
            </button>
          </div>
        )}

        {!result ? (
          <EmptyState
            title="Run A* Search to optimize today's schedule"
            description="Python A* evaluates CRITICAL–LOW priorities, preferred windows, dependencies, deadlines, and sleep capacity."
          />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 rounded-lg border border-slate-800 bg-[#080B12] p-4">
              <div>
                <div className="text-xs text-[#9CA3AF]">Feasibility</div>
                <div className={`mt-1 font-mono text-sm font-semibold ${result.feasible ? 'text-[#10B981]' : 'text-[#F59E0B]'}`}>
                  {result.feasible ? 'Feasible Today' : 'Revised Plan'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Search Cost f(n)</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                  {result.fCost} <span className="text-[11px] text-[#9CA3AF]">(g={result.gCost}+h={result.hCost})</span>
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">States Expanded</div>
                <div className="mt-1 font-mono text-sm font-semibold text-[#3B82F6] tabular-nums">
                  {result.nodesExpanded}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Tasks / Time</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                  {result.totalTasksProcessed ?? rankings.length} tasks · {result.executionTimeMs ?? 0}ms
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Workload / Available</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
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
              <h3 className="text-sm font-semibold text-white mb-2">Priority Rankings &amp; Optimized Time Slots</h3>
              {rankings.length === 0 ? (
                <p className="text-xs text-[#9CA3AF]">No tasks fit within the selected window before sleep cutoff.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#080B12]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-[#9CA3AF]">
                      <tr>
                        <th className="px-3.5 py-2.5">Rank</th>
                        <th className="px-3.5 py-2.5">Priority</th>
                        <th className="px-3.5 py-2.5">Task</th>
                        <th className="px-3.5 py-2.5">Time Slot</th>
                        <th className="px-3.5 py-2.5">Duration</th>
                        <th className="px-3.5 py-2.5">Window / Deadline</th>
                        <th className="px-3.5 py-2.5">Why Scheduled Here</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {rankings.map((slot, i) => (
                        <tr key={slot.taskId} className="hover:bg-slate-900/40">
                          <td className="px-3.5 py-2.5 font-mono text-[#3B82F6] font-semibold">
                            #{slot.rank ?? i + 1}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                                PRIORITY_BADGE_CLASS[slot.priority] ?? PRIORITY_BADGE_CLASS.LOW
                              }`}
                            >
                              {slot.priority}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-medium text-white">{slot.title}</div>
                            <div className="text-[11px] text-[#9CA3AF] font-mono">
                              {slot.category} · {slot.taskNature}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[#10B981] tabular-nums whitespace-nowrap">
                            {slot.startTime} – {slot.endTime}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[#E5E7EB] tabular-nums">
                            {slot.durationMin}m
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#9CA3AF]">
                            <div>{slot.preferredWindow ? `Pref: ${slot.preferredWindow}` : 'Any window'}</div>
                            {slot.deadline && <div className="text-amber-300">Due: {slot.deadline.slice(0, 16)}</div>}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#D1D5DB] max-w-xs">
                            {slot.schedulingExplanation || `Step cost ${slot.stepCost}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {(result.deferredTasks ?? []).length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-[#F59E0B] mb-2">
                  Rescheduled to Tomorrow (Capacity / Cutoff Protection)
                </h3>
                <ul className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#080B12]">
                  {(result.deferredTasks ?? []).map((dt) => (
                    <li key={dt.taskId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
                      <span className="text-[#D1D5DB] font-medium">
                        {dt.title} <span className="font-mono text-[#9CA3AF]">({dt.priority} · {dt.durationMin}m)</span>
                      </span>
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

const SEVERITY_STYLE: Record<string, string> = {
  CRITICAL: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
  HIGH: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
  MEDIUM: 'border-blue-500/40 bg-blue-500/10 text-blue-200',
  LOW: 'border-slate-700 bg-slate-900/60 text-slate-300',
};

export function AOStarPlannerPage({
  result,
  onRunAOStar,
}: {
  result: AOStarResultPayload | null;
  onRunAOStar: (strictnessLevel?: number) => Promise<void>;
}) {
  const [strictness, setStrictness] = useState(2);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('ROOT');

  const handleRun = async () => {
    setRunning(true);
    setErrorMsg(null);
    try {
      await onRunAOStar(strictness);
      setSelectedNodeId('ROOT');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AO* Planner execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const graphNodes = result?.solutionGraph?.nodes ?? [];
  const graphEdges = result?.solutionGraph?.edges ?? [];

  const groupedGraph = useMemo(() => {
    const rootNodes = graphNodes.filter((n) => n.type === 'ROOT');
    const strategyNodes = graphNodes.filter((n) => n.id.startsWith('STRAT_'));
    const subgoalNodes = graphNodes.filter(
      (n) => (n.type === 'OR' || n.type === 'AND') && !n.id.startsWith('STRAT_')
    );
    const leafNodes = graphNodes.filter((n) => n.type === 'LEAF');
    return { rootNodes, strategyNodes, subgoalNodes, leafNodes };
  }, [graphNodes]);

  const inspectedNode =
    graphNodes.find((n) => n.id === selectedNodeId) ?? graphNodes[0] ?? null;
  const inspectedOutgoing = inspectedNode
    ? graphEdges.filter((e) => e.from === inspectedNode.id)
    : [];

  return (
    <div className="space-y-6">
      <Panel
        title="AO* Search Multi-Strategy Productivity Planner"
        subtitle="Interactive AND-OR graph search connecting tasks, A* schedule state, website limits, and behavioral history across 10 strategy categories"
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

        {errorMsg && (
          <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {result?.outdated && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <span className="inline-flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-amber-400 shrink-0" />
              <span>A* schedule or tasks updated after this AO* plan was generated. Re-run AO* to synchronize recommendations.</span>
            </span>
            <button
              type="button"
              onClick={handleRun}
              className="rounded-md bg-amber-500/20 px-3 py-1 font-medium text-amber-100 hover:bg-amber-500/30"
            >
              Re-run AO*
            </button>
          </div>
        )}

        {!result ? (
          <EmptyState
            title="Run AO* Search to compute optimal AND-OR intervention graph"
            description="Analyzes unfinished tasks, A* schedule feasibility, website distractions, and historical adherence to synthesize an actionable plan."
          />
        ) : (
          <div className="space-y-6">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 rounded-lg border border-slate-800 bg-[#080B12] p-4">
              <div className="col-span-2 sm:col-span-1">
                <div className="text-xs text-[#9CA3AF]">Chosen Strategy</div>
                <div className="mt-1 text-sm font-semibold text-white">{result.chosenStrategy}</div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Total Graph Cost</div>
                <div className="mt-1 font-mono text-base font-semibold text-[#8B5CF6] tabular-nums">
                  {result.totalCost}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Expected Benefit</div>
                <div className="mt-1 font-mono text-base font-semibold text-[#10B981] tabular-nums">
                  +{result.expectedBenefit ?? result.netUtility} <span className="text-xs text-[#9CA3AF]">(Net +{result.netUtility})</span>
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Nodes / Passes</div>
                <div className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
                  {result.nodesEvaluated ?? graphNodes.length} nodes · {result.iterations} passes
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Execution Time</div>
                <div className="mt-1 font-mono text-base font-semibold text-[#3B82F6] tabular-nums">
                  {result.executionTimeMs ?? 0} ms ({result.solved ? 'SOLVED' : 'PARTIAL'})
                </div>
              </div>
            </div>

            <p className="text-sm text-[#D1D5DB]">{result.explanation}</p>

            {/* A. Detected Problems & Severity Summary */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white inline-flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-400" />
                  <span>Detected Productivity Bottlenecks</span>
                </h3>
                <span className="text-xs text-[#9CA3AF]">{result.problemSeveritySummary}</span>
              </div>
              {(result.detectedProblems ?? []).length === 0 ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                  <span>No high-risk bottlenecks detected. Maintaining preventative focus structure.</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {result.detectedProblems.map((prob) => (
                    <div
                      key={prob.code}
                      className={`rounded-lg border p-3.5 text-xs space-y-1 ${SEVERITY_STYLE[prob.severity] ?? SEVERITY_STYLE.MEDIUM}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">{prob.title}</span>
                        <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-black/30">
                          {prob.severity}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] opacity-90">{prob.metricSummary}</div>
                      <div className="opacity-85">{prob.impact}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* H. Interactive AND-OR Solution Graph */}
            {graphNodes.length > 0 && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-[#080B12] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white inline-flex items-center gap-2">
                    <GitBranch className="h-4 w-4 text-[#8B5CF6]" />
                    <span>Interactive AND-OR Solution Graph</span>
                  </h3>
                  <div className="flex items-center gap-3 text-[11px] text-[#9CA3AF]">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#8B5CF6]" /> Optimal Selected Path
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-slate-700" /> Explored Alternative
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-8 space-y-3">
                    {[
                      { tier: 'Root Goal (OR Choice)', items: groupedGraph.rootNodes },
                      { tier: 'Level 1 · Composite Strategy Branches (AND Nodes)', items: groupedGraph.strategyNodes },
                      { tier: 'Level 2 · Subgoals (OR / AND Hyper-Arcs)', items: groupedGraph.subgoalNodes },
                      { tier: 'Level 3 · Executable Leaf Actions (A–J)', items: groupedGraph.leafNodes },
                    ]
                      .filter((g) => g.items.length > 0)
                      .map((group) => (
                        <div key={group.tier} className="space-y-1.5">
                          <div className="text-[11px] font-mono uppercase tracking-wider text-[#6B7280]">
                            {group.tier}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {group.items.map((node) => {
                              const isSelected = node.selected !== false;
                              const isInspected = inspectedNode?.id === node.id;
                              return (
                                <button
                                  key={node.id}
                                  type="button"
                                  onClick={() => setSelectedNodeId(node.id)}
                                  className={`rounded-lg border px-3 py-2 text-left text-xs transition-all ${
                                    isInspected
                                      ? 'border-[#3B82F6] bg-[#3B82F6]/20 ring-1 ring-[#3B82F6]'
                                      : isSelected
                                      ? 'border-[#8B5CF6]/70 bg-[#8B5CF6]/15 text-white'
                                      : 'border-slate-800 bg-[#111827] text-[#9CA3AF] opacity-75 hover:opacity-100'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                                    <span className="rounded bg-black/40 px-1.5 py-0.5 text-[#C4B5FD]">
                                      {node.type}
                                    </span>
                                    <span>{node.actionCode ? `[${node.actionCode}]` : node.id}</span>
                                    <span className="ml-auto text-[#10B981]">c={node.cost}</span>
                                  </div>
                                  <div className="mt-1 font-medium text-white max-w-[200px] truncate">
                                    {node.label}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                  </div>

                  {/* Node Inspector */}
                  <div className="lg:col-span-4 rounded-lg border border-slate-800 bg-[#111827] p-4 space-y-3 h-fit">
                    <div className="text-xs font-mono text-[#8B5CF6]">AND-OR NODE INSPECTOR</div>
                    {inspectedNode ? (
                      <>
                        <div>
                          <div className="text-sm font-semibold text-white">{inspectedNode.label}</div>
                          <div className="mt-1 flex flex-wrap gap-2 font-mono text-[11px] text-[#9CA3AF]">
                            <span>ID: {inspectedNode.id}</span>
                            <span>Type: {inspectedNode.type}</span>
                            <span>Cost: {inspectedNode.cost}</span>
                          </div>
                        </div>
                        <div
                          className={`rounded px-2.5 py-1 text-xs font-medium ${
                            inspectedNode.selected !== false
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-slate-800 text-[#9CA3AF]'
                          }`}
                        >
                          {inspectedNode.selected !== false
                            ? 'Active in Optimal Solution Path'
                            : 'Non-selected Alternative Branch'}
                        </div>
                        {inspectedNode.statusNote && (
                          <p className="text-xs text-[#D1D5DB]">{inspectedNode.statusNote}</p>
                        )}
                        {inspectedOutgoing.length > 0 && (
                          <div className="space-y-1.5 pt-2 border-t border-slate-800">
                            <div className="text-[11px] font-mono text-[#9CA3AF]">Outgoing Hyper-Arcs:</div>
                            <ul className="space-y-1 text-xs">
                              {inspectedOutgoing.map((edge, idx) => (
                                <li
                                  key={`${edge.from}-${edge.to}-${idx}`}
                                  className={`flex items-center justify-between rounded px-2 py-1 ${
                                    edge.selected ? 'bg-[#8B5CF6]/15 text-white' : 'bg-[#080B12] text-[#9CA3AF]'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setSelectedNodeId(edge.to)}
                                    className="text-left hover:underline truncate"
                                  >
                                    {edge.connector} &rarr; {edge.to}
                                  </button>
                                  <span className="font-mono text-[10px] shrink-0">+{edge.arcCost}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            )}

            {/* D & E: Step-by-Step Action Plan & Time-Saving Recommendations */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <h3 className="text-sm font-semibold text-white mb-2">Step-by-Step Action Plan</h3>
                {(result.stepByStepActionPlan ?? []).length === 0 ? (
                  <p className="rounded-lg border border-slate-800 bg-[#080B12] p-3 text-xs text-[#9CA3AF]">
                    Execute AO* Search to generate step-by-step action guidance.
                  </p>
                ) : (
                  <ol className="space-y-2">
                    {result.stepByStepActionPlan.map((step) => (
                      <li key={step.step} className="rounded-lg border border-slate-800 bg-[#080B12] p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">
                            <span className="font-mono text-[#8B5CF6] mr-1.5">Step {step.step}.</span>
                            {step.title}
                          </span>
                          <span className="font-mono text-[10px] text-[#10B981]">{step.category}</span>
                        </div>
                        <div className="mt-1 text-[#9CA3AF]">{step.durationOrRule}</div>
                        <div className="mt-1 text-[#D1D5DB]">{step.expectedBenefit}</div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-white mb-2 inline-flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-[#10B981]" />
                    <span>Time-Saving Recommendations</span>
                  </h3>
                  {(result.timeSavingRecommendations ?? []).length === 0 ? (
                    <p className="rounded-lg border border-slate-800 bg-[#080B12] p-3 text-xs text-[#9CA3AF]">
                      Website distractions and workload are within healthy limits today.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {result.timeSavingRecommendations.map((rec, idx) => (
                        <li key={idx} className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-white">{rec.domainOrSource}</span>
                            <span className="font-mono text-[#10B981]">Save ~{rec.estimatedSavedMin}m/day</span>
                          </div>
                          <div className="text-[#9CA3AF] font-mono">
                            Current: {rec.currentMin}m &rarr; Suggested Cap: {rec.recommendedCapMin}m
                          </div>
                          <div className="text-[#D1D5DB]">{rec.action}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* G. Execution Priority Order */}
                {(result.executionPriorityOrder ?? []).length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-white mb-2">Execution Priority Order</h3>
                    <ul className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#080B12]">
                      {result.executionPriorityOrder.map((item) => (
                        <li key={item.actionCode} className="flex items-center justify-between px-3.5 py-2 text-xs">
                          <span className="text-white">
                            <span className="font-mono text-[#8B5CF6] mr-2">#{item.rank}</span>
                            <span className="font-mono text-[#9CA3AF] mr-1.5">[{item.actionCode}]</span>
                            {item.title}
                          </span>
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                              PRIORITY_BADGE_CLASS[item.priority] ?? PRIORITY_BADGE_CLASS.LOW
                            }`}
                          >
                            {item.priority} ({item.urgencyScore})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            {/* F. 10-Category Strategy Cost/Benefit/Risk Breakdown */}
            {(result.strategyBreakdown ?? []).length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-white mb-2">
                  10-Category Strategy Evaluation (Cost · Benefit · Risk · Net Value)
                </h3>
                <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#080B12]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-[#9CA3AF]">
                      <tr>
                        <th className="px-3.5 py-2.5">Category</th>
                        <th className="px-3.5 py-2.5">Strategy</th>
                        <th className="px-3.5 py-2.5">Cost</th>
                        <th className="px-3.5 py-2.5">Benefit</th>
                        <th className="px-3.5 py-2.5">Risk</th>
                        <th className="px-3.5 py-2.5">Net Value</th>
                        <th className="px-3.5 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {result.strategyBreakdown.map((row) => (
                        <tr key={row.code} className={row.selected ? 'bg-[#8B5CF6]/10' : ''}>
                          <td className="px-3.5 py-2 text-[#9CA3AF]">{row.category}</td>
                          <td className="px-3.5 py-2 font-medium text-white">{row.strategyName}</td>
                          <td className="px-3.5 py-2 font-mono text-[#D1D5DB]">{row.cost}</td>
                          <td className="px-3.5 py-2 font-mono text-[#10B981]">+{row.benefit}</td>
                          <td className="px-3.5 py-2 font-mono text-[#F59E0B]">{row.risk}</td>
                          <td className="px-3.5 py-2 font-mono font-semibold text-white">+{row.netValue}</td>
                          <td className="px-3.5 py-2">
                            <span
                              className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                                row.selected
                                  ? 'bg-[#8B5CF6] text-white'
                                  : 'bg-slate-800 text-[#9CA3AF]'
                              }`}
                            >
                              {row.selected ? 'ACTIVE' : 'AVAILABLE'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* C & I: Action Details + Alternatives */}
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
                <h3 className="text-sm font-semibold text-white mb-2">Alternative OR Branch Comparison</h3>
                {(result.alternatives ?? []).length === 0 ? (
                  <p className="rounded-lg border border-slate-800 bg-[#080B12] px-4 py-3 text-xs text-[#9CA3AF]">
                    Click Execute AO* Search to compare all 5 live AND-OR strategy branches.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#080B12]">
                    {(result.alternatives ?? []).map((alt) => (
                      <li key={alt.branchId} className="px-4 py-2.5 text-xs space-y-0.5">
                        <div className="flex items-center justify-between">
                          <span className={alt.selected ? 'font-semibold text-[#10B981]' : 'text-[#9CA3AF]'}>
                            {alt.strategyName} {alt.selected ? '(Selected)' : ''}
                          </span>
                          <span className="font-mono tabular-nums text-[#D1D5DB]">
                            cost {alt.totalCost}
                          </span>
                        </div>
                        {alt.reason && <div className="text-[11px] text-[#6B7280]">{alt.reason}</div>}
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
