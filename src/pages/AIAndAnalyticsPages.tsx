import { useEffect, useMemo, useRef, useState } from 'react';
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
  AOStarGraphNode,
  AOStarResultPayload,
  AStarResultPayload,
  DisciplineResult,
  TaskItem,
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

const STRICTNESS_LEVELS = [
  { level: 1, label: 'Level 1: Flexible', hint: 'Gentle pacing & deadline buffer' },
  { level: 2, label: 'Level 2: Balanced', hint: 'Guided focus + priority alignment' },
  { level: 3, label: 'Level 3: Disciplined', hint: 'Strict blocking & deadline lock' },
  { level: 4, label: 'Level 4: Max Discipline', hint: 'Deep focus & hard constraint guard' },
] as const;

interface LayoutNode extends AOStarGraphNode {
  row: number;
  x: number;
  y: number;
}

const GRAPH_NODE_W = 164;
const GRAPH_NODE_H = 74;
const GRAPH_COL_GAP = 18;
const GRAPH_ROW_PITCH = 124;
const GRAPH_PAD_X = 24;
const GRAPH_PAD_Y = 24;

function getNodeVisualRow(node: AOStarGraphNode): number {
  if (node.type === 'ROOT' || node.id === 'ROOT') return 0;
  if (node.id.startsWith('STRAT_')) return 1;
  if (node.type === 'LEAF') return 4;
  if (
    node.id === 'OR_FOCUS' ||
    node.id === 'OR_TRIAGE' ||
    node.id === 'OR_TASK_QUEUE'
  ) {
    return 2;
  }
  return 3;
}

export function AOStarPlannerPage({
  result,
  tasks = [],
  defaultStrictness = 2,
  onRunAOStar,
}: {
  result: AOStarResultPayload | null;
  tasks?: TaskItem[];
  defaultStrictness?: number;
  onRunAOStar: (strictnessLevel?: number) => Promise<void>;
}) {
  const [strictness, setStrictness] = useState<number>(result?.strictnessLevel ?? defaultStrictness);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('ROOT');
  const [graphScope, setGraphScope] = useState<'all' | 'optimal'>('all');
  const runReqSeqRef = useRef(0);
  const autoTriggeredRef = useRef(false);

  // Sync strictness button highlight with persisted result strictness when updated from server
  useEffect(() => {
    if (result?.strictnessLevel && !running) {
      setStrictness(result.strictnessLevel);
    }
  }, [result?.strictnessLevel, running]);

  // Keep selected node synced across graph re-computations (fallback to ROOT if removed)
  useEffect(() => {
    const nodes = result?.solutionGraph?.nodes ?? [];
    if (nodes.length === 0) return;
    if (!nodes.some((n) => n.id === selectedNodeId)) {
      setSelectedNodeId(nodes[0]?.id || 'ROOT');
    }
  }, [result, selectedNodeId]);

  const executeAOStar = async (targetStrictness: number) => {
    const reqId = ++runReqSeqRef.current;
    setStrictness(targetStrictness);
    setRunning(true);
    setErrorMsg(null);
    try {
      await onRunAOStar(targetStrictness);
    } catch (err) {
      if (runReqSeqRef.current === reqId) {
        setErrorMsg(err instanceof Error ? err.message : 'AO* Planner execution failed.');
      }
    } finally {
      if (runReqSeqRef.current === reqId) {
        setRunning(false);
      }
    }
  };

  // Auto-run once if user navigates to AO* Strategy Planner with no generated graph yet
  useEffect(() => {
    if (!result && !autoTriggeredRef.current && !running) {
      autoTriggeredRef.current = true;
      executeAOStar(strictness);
    }
  }, [result, running]);

  const handleRun = () => executeAOStar(strictness);

  const liveTaskStats = useMemo(() => {
    const pending = tasks.filter((t) => t.status !== 'COMPLETED');
    const completed = tasks.filter((t) => t.status === 'COMPLETED');
    const remainingMin = pending.reduce(
      (s, t) => s + Math.max(0, (t.estimatedMinutes || 0) - (t.completedMinutes || 0)),
      0
    );
    const loggedOnTasksMin = tasks.reduce((s, t) => s + Math.max(0, t.completedMinutes || 0), 0);
    return {
      pendingCount: pending.length,
      completedCount: completed.length,
      remainingMin,
      loggedMin: result?.totalLoggedMin ?? loggedOnTasksMin,
    };
  }, [tasks, result?.totalLoggedMin]);

  const allGraphNodes = result?.solutionGraph?.nodes ?? [];
  const allGraphEdges = result?.solutionGraph?.edges ?? [];

  const visibleGraph = useMemo(() => {
    const filteredNodes =
      graphScope === 'optimal'
        ? allGraphNodes.filter((n) => n.selected || n.id === selectedNodeId)
        : allGraphNodes;

    const visibleIds = new Set(filteredNodes.map((n) => n.id));
    const filteredEdges = allGraphEdges.filter(
      (e) => visibleIds.has(e.from) && visibleIds.has(e.to)
    );

    const rows = new Map<number, AOStarGraphNode[]>();
    for (const node of filteredNodes) {
      const r = getNodeVisualRow(node);
      const bucket = rows.get(r) ?? [];
      bucket.push(node);
      rows.set(r, bucket);
    }

    // Order each tier cleanly: Task Manager leaves first, then Action leaves, Optimal strategies prominent
    const sortBucket = (bucket: AOStarGraphNode[], rowIdx: number) => {
      if (rowIdx === 1) {
        const order = ['STRAT_GENTLE', 'STRAT_MODERATE', 'STRAT_STRICT', 'STRAT_DEEP_FOCUS', 'STRAT_LATE_NIGHT'];
        return [...bucket].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      }
      if (rowIdx === 4) {
        return [...bucket].sort((a, b) => {
          const aIsTask = a.taskId ? 0 : 1;
          const bIsTask = b.taskId ? 0 : 1;
          if (aIsTask !== bIsTask) return aIsTask - bIsTask;
          return (a.actionCode || a.id).localeCompare(b.actionCode || b.id);
        });
      }
      return bucket;
    };

    const sortedRowKeys = Array.from(rows.keys()).sort((a, b) => a - b);
    const maxCols = Math.max(
      1,
      ...sortedRowKeys.map((r) => (rows.get(r) ?? []).length)
    );
    const canvasW = Math.max(
      760,
      GRAPH_PAD_X * 2 + maxCols * GRAPH_NODE_W + Math.max(0, maxCols - 1) * GRAPH_COL_GAP
    );
    const canvasH =
      GRAPH_PAD_Y * 2 +
      Math.max(1, sortedRowKeys.length) * GRAPH_NODE_H +
      Math.max(0, sortedRowKeys.length - 1) * (GRAPH_ROW_PITCH - GRAPH_NODE_H);

    const layoutNodes: LayoutNode[] = [];
    const nodePos = new Map<string, LayoutNode>();

    sortedRowKeys.forEach((rowKey, visualRowIdx) => {
      const bucket = sortBucket(rows.get(rowKey) ?? [], rowKey);
      const rowContentW =
        bucket.length * GRAPH_NODE_W + Math.max(0, bucket.length - 1) * GRAPH_COL_GAP;
      const startX = (canvasW - rowContentW) / 2;
      const y = GRAPH_PAD_Y + visualRowIdx * GRAPH_ROW_PITCH;

      bucket.forEach((node, idx) => {
        const x = startX + idx * (GRAPH_NODE_W + GRAPH_COL_GAP);
        const ln: LayoutNode = { ...node, row: visualRowIdx, x, y };
        layoutNodes.push(ln);
        nodePos.set(ln.id, ln);
      });
    });

    return { layoutNodes, nodePos, filteredEdges, canvasW, canvasH };
  }, [allGraphNodes, allGraphEdges, graphScope, selectedNodeId]);

  const inspectedNode =
    allGraphNodes.find((n) => n.id === selectedNodeId) ?? allGraphNodes[0] ?? null;
  const inspectedOutgoing = inspectedNode
    ? allGraphEdges.filter((e) => e.from === inspectedNode.id)
    : [];
  const inspectedParents = useMemo(() => {
    if (!inspectedNode) return [];
    if (inspectedNode.parentIds && inspectedNode.parentIds.length > 0) {
      return inspectedNode.parentIds;
    }
    return Array.from(
      new Set(allGraphEdges.filter((e) => e.to === inspectedNode.id).map((e) => e.from))
    );
  }, [inspectedNode, allGraphEdges]);

  const activeStrictnessMeta =
    STRICTNESS_LEVELS.find((s) => s.level === strictness) ?? STRICTNESS_LEVELS[1];

  return (
    <div className="space-y-6">
      <Panel
        title="AO* Search Multi-Strategy Productivity Planner"
        subtitle="Interactive AND-OR graph search connecting real Task Manager items, dependencies, A* feasibility, website distractions, and behavioral history"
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
        {/* Strictness selector: triggers fresh AO* evaluation immediately */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#9CA3AF] mr-1">Strictness Mode:</span>
            {STRICTNESS_LEVELS.map((opt) => (
              <button
                key={opt.level}
                type="button"
                disabled={running}
                onClick={() => executeAOStar(opt.level)}
                title={opt.hint}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
                  strictness === opt.level
                    ? 'bg-[#8B5CF6] text-white shadow-sm'
                    : 'border border-slate-700 text-[#9CA3AF] hover:border-slate-500 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono text-[#9CA3AF]">
            Active: <span className="text-white">{activeStrictnessMeta.label}</span> ({activeStrictnessMeta.hint})
          </span>
        </div>

        {/* Live Task Manager context bar */}
        <div className="mb-5 flex flex-wrap items-center gap-4 rounded-lg border border-slate-800/80 bg-[#080B12] px-4 py-2.5 text-xs text-[#9CA3AF]">
          <span>
            Task Manager Sync:{' '}
            <strong className="text-white font-mono">{liveTaskStats.pendingCount}</strong> pending ·{' '}
            <strong className="text-[#10B981] font-mono">{liveTaskStats.completedCount}</strong> completed
          </span>
          <span>
            Remaining Workload:{' '}
            <strong className="text-white font-mono">{formatMinutesHuman(liveTaskStats.remainingMin)}</strong>
          </span>
          <span>
            Logged Progress:{' '}
            <strong className="text-white font-mono">
              {liveTaskStats.loggedMin > 0 ? formatMinutesHuman(liveTaskStats.loggedMin) : 'Not recorded'}
            </strong>
          </span>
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
              <span>Task Manager or A* schedule updated. Re-run AO* to synchronize recommendations.</span>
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
            description="Analyzes Task Manager obligations, dependencies, A* schedule feasibility, and strictness constraints to synthesize an interactive plan."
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
                {result.insufficientBenefitData || result.expectedBenefit == null ? (
                  <div className="mt-1 font-mono text-sm font-medium text-[#9CA3AF]">
                    Insufficient data
                  </div>
                ) : (
                  <div className="mt-1 font-mono text-base font-semibold text-[#10B981] tabular-nums">
                    +{result.expectedBenefit}{' '}
                    <span className="text-xs text-[#9CA3AF]">(Net +{result.netUtility})</span>
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Expanded / Passes</div>
                <div className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
                  {result.nodesEvaluated ?? allGraphNodes.length}/{result.totalNodes ?? allGraphNodes.length} ·{' '}
                  {result.iterations} passes
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9CA3AF]">Execution Status</div>
                <div className="mt-1 font-mono text-base font-semibold text-[#3B82F6] tabular-nums">
                  {result.executionTimeMs ?? 0} ms ({result.solved ? 'SOLVED' : 'BLOCKED'})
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
                  <span>{result.problemSeveritySummary || 'No high-risk bottlenecks detected.'}</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {result.detectedProblems.map((prob) => (
                    <div
                      key={prob.code}
                      className={`rounded-lg border p-3.5 text-xs space-y-1 ${
                        SEVERITY_STYLE[prob.severity] ?? SEVERITY_STYLE.MEDIUM
                      }`}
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

            {/* H. Interactive Visual AND-OR Solution Graph & 12-Field Node Inspector */}
            {allGraphNodes.length > 0 && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-[#080B12] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-sm font-semibold text-white inline-flex items-center gap-2">
                      <GitBranch className="h-4 w-4 text-[#8B5CF6]" />
                      <span>Interactive AND-OR Solution Graph</span>
                    </h3>
                    <div className="inline-flex rounded-lg border border-slate-800 bg-[#111827] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setGraphScope('all')}
                        className={`rounded-md px-2.5 py-1 font-medium ${
                          graphScope === 'all' ? 'bg-[#8B5CF6] text-white' : 'text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        All Branches ({allGraphNodes.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setGraphScope('optimal')}
                        className={`rounded-md px-2.5 py-1 font-medium ${
                          graphScope === 'optimal' ? 'bg-[#8B5CF6] text-white' : 'text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        Optimal Path Only
                      </button>
                    </div>
                  </div>

                  {/* Graph Legend */}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#9CA3AF]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#8B5CF6]" /> Optimal Path
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-slate-500" /> Explored
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" /> Pruned / Impossible
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-slate-800 border border-slate-600" /> Unexplored
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#C4B5FD]">
                      [OR] Choice · [AND] Required · [TASK] Leaf
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  {/* Top-Down Hierarchical SVG + Interactive Node Canvas */}
                  <div className="lg:col-span-8 rounded-lg border border-slate-800/90 bg-[#05080F] overflow-x-auto">
                    <div
                      className="relative select-none"
                      style={{
                        width: `${visibleGraph.canvasW}px`,
                        height: `${visibleGraph.canvasH}px`,
                      }}
                    >
                      <svg
                        width={visibleGraph.canvasW}
                        height={visibleGraph.canvasH}
                        className="absolute inset-0 pointer-events-none"
                      >
                        {visibleGraph.filteredEdges.map((edge, idx) => {
                          const fromNode = visibleGraph.nodePos.get(edge.from);
                          const toNode = visibleGraph.nodePos.get(edge.to);
                          if (!fromNode || !toNode) return null;

                          const x1 = fromNode.x + GRAPH_NODE_W / 2;
                          const y1 = fromNode.y + GRAPH_NODE_H;
                          const x2 = toNode.x + GRAPH_NODE_W / 2;
                          const y2 = toNode.y;
                          const midY = (y1 + y2) / 2;
                          const d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;

                          const isSelEdge = Boolean(edge.selected);
                          const isPrunedEdge = Boolean(edge.pruned) && !isSelEdge;
                          const stroke = isSelEdge
                            ? '#8B5CF6'
                            : isPrunedEdge
                            ? 'rgba(244, 63, 94, 0.4)'
                            : 'rgba(100, 116, 139, 0.48)';

                          return (
                            <g key={`${edge.from}-${edge.to}-${idx}`}>
                              <path
                                d={d}
                                fill="none"
                                stroke={stroke}
                                strokeWidth={isSelEdge ? 2.6 : 1.35}
                                strokeDasharray={isPrunedEdge ? '5 4' : undefined}
                              />
                              <circle
                                cx={x2}
                                cy={y2}
                                r={isSelEdge ? 3.5 : 2.3}
                                fill={isSelEdge ? '#A78BFA' : stroke}
                              />
                            </g>
                          );
                        })}
                      </svg>

                      {visibleGraph.layoutNodes.map((node) => {
                        const isOptimal = node.selected === true;
                        const isPruned = Boolean(node.pruned || node.impossible);
                        const isUnexplored = node.expanded === false && !isOptimal && !isPruned;
                        const isInspected = inspectedNode?.id === node.id;
                        const typeLabel = node.taskId ? 'TASK' : node.type;

                        let cardStyle = 'border-slate-700 bg-[#111827] text-slate-200 hover:border-slate-500';
                        if (isPruned) {
                          cardStyle =
                            'border-rose-500/45 border-dashed bg-rose-950/25 text-rose-200 hover:border-rose-400';
                        } else if (isOptimal) {
                          cardStyle =
                            'border-[#8B5CF6] bg-[#8B5CF6]/20 text-white shadow-[0_0_16px_rgba(139,92,246,0.18)]';
                        } else if (isUnexplored) {
                          cardStyle = 'border-slate-800 bg-[#0B0F17] text-[#9CA3AF] opacity-65 hover:opacity-95';
                        }

                        if (isInspected) {
                          cardStyle += ' ring-2 ring-[#3B82F6] border-[#3B82F6]';
                        }

                        return (
                          <button
                            key={node.id}
                            type="button"
                            onClick={() => setSelectedNodeId(node.id)}
                            style={{
                              left: `${node.x}px`,
                              top: `${node.y}px`,
                              width: `${GRAPH_NODE_W}px`,
                              height: `${GRAPH_NODE_H}px`,
                            }}
                            className={`absolute rounded-lg border px-2.5 py-2 text-left transition-all flex flex-col justify-between ${cardStyle}`}
                          >
                            <div className="flex items-center gap-1 font-mono text-[10px] leading-none">
                              <span
                                className={`rounded px-1.5 py-0.5 font-semibold ${
                                  node.taskId
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : node.type === 'AND'
                                    ? 'bg-blue-500/20 text-blue-300'
                                    : node.type === 'OR' || node.type === 'ROOT'
                                    ? 'bg-violet-500/25 text-violet-200'
                                    : 'bg-black/40 text-[#C4B5FD]'
                                }`}
                              >
                                {typeLabel}
                              </span>
                              <span className="truncate text-[#9CA3AF]">
                                {node.actionCode ? `[${node.actionCode}]` : node.id}
                              </span>
                              {isPruned && (
                                <span className="ml-auto rounded bg-rose-500/25 px-1 py-0.5 text-[9px] text-rose-200">
                                  {node.impossible ? 'IMP' : 'PRUNED'}
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] font-medium text-white leading-tight line-clamp-2">
                              {node.label}
                            </div>

                            <div className="flex items-center justify-between font-mono text-[10px] leading-none text-[#9CA3AF]">
                              <span className="text-[#10B981]">c={node.cost}</span>
                              <span>h={node.heuristic ?? node.cost}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Complete 12-Field AND-OR Node Inspector */}
                  <div className="lg:col-span-4 rounded-lg border border-slate-800 bg-[#111827] p-4 space-y-3 h-fit">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono text-[#8B5CF6] font-semibold">
                        AND-OR NODE INSPECTOR
                      </span>
                      {inspectedNode && (
                        <span className="font-mono text-[10px] rounded bg-slate-800 px-2 py-0.5 text-[#C4B5FD]">
                          {inspectedNode.type}
                        </span>
                      )}
                    </div>

                    {inspectedNode ? (
                      <>
                        <div>
                          <div className="text-sm font-semibold text-white">{inspectedNode.label}</div>
                          <div className="mt-1 font-mono text-[11px] text-[#9CA3AF]">
                            ID: <span className="text-slate-200">{inspectedNode.id}</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800/90 bg-[#080B12] p-2.5 text-[11px]">
                          <div>
                            <div className="text-[#6B7280]">Solution Cost</div>
                            <div className="font-mono font-semibold text-[#10B981]">{inspectedNode.cost}</div>
                          </div>
                          <div>
                            <div className="text-[#6B7280]">Heuristic (h)</div>
                            <div className="font-mono font-semibold text-[#8B5CF6]">
                              {inspectedNode.heuristic ?? inspectedNode.cost}
                            </div>
                          </div>
                          <div>
                            <div className="text-[#6B7280]">Children Count</div>
                            <div className="font-mono font-semibold text-white">
                              {inspectedNode.childrenCount ?? inspectedOutgoing.length}
                            </div>
                          </div>
                          <div>
                            <div className="text-[#6B7280]">Expansion Status</div>
                            <div className="font-mono font-semibold text-slate-200">
                              {inspectedNode.expanded === false ? 'Unexpanded' : 'Expanded'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[#6B7280]">Selection Status</div>
                            <div
                              className={`font-mono font-semibold ${
                                inspectedNode.selected ? 'text-emerald-300' : 'text-slate-300'
                              }`}
                            >
                              {inspectedNode.selected ? 'Selected' : 'Not Selected'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[#6B7280]">Pruning Status</div>
                            <div
                              className={`font-mono font-semibold ${
                                inspectedNode.pruned || inspectedNode.impossible
                                  ? 'text-rose-300'
                                  : 'text-emerald-300'
                              }`}
                            >
                              {inspectedNode.impossible
                                ? 'Impossible'
                                : inspectedNode.pruned
                                ? 'Pruned'
                                : 'Active'}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#9CA3AF]">Optimal-Path Status:</span>
                            <span
                              className={`rounded px-2 py-0.5 font-mono text-[10px] font-medium ${
                                inspectedNode.impossible
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : inspectedNode.selected
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : inspectedNode.pruned
                                  ? 'bg-rose-500/15 text-rose-200'
                                  : 'bg-slate-800 text-[#9CA3AF]'
                              }`}
                            >
                              {inspectedNode.selectionStatus ||
                                (inspectedNode.selected ? 'SELECTED_OPTIMAL' : 'EXPLORED_ALTERNATIVE')}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="text-[#9CA3AF]">Parent Node(s):</span>
                            {inspectedParents.length === 0 ? (
                              <span className="font-mono text-slate-400">None (ROOT)</span>
                            ) : (
                              inspectedParents.map((pid) => (
                                <button
                                  key={pid}
                                  type="button"
                                  onClick={() => setSelectedNodeId(pid)}
                                  className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-[#C4B5FD] hover:bg-slate-700"
                                >
                                  {pid}
                                </button>
                              ))
                            )}
                          </div>
                        </div>

                        <div className="rounded-lg border border-slate-800 bg-[#080B12] p-2.5 space-y-1">
                          <div className="text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF]">
                            Decision Explanation
                          </div>
                          <p className="text-xs text-[#D1D5DB] leading-relaxed">
                            {inspectedNode.explanation || inspectedNode.statusNote}
                          </p>
                          {inspectedNode.pruneReason && (
                            <p className="text-[11px] text-rose-300 pt-1">
                              Prune/Constraint Note: {inspectedNode.pruneReason}
                            </p>
                          )}
                        </div>

                        {inspectedNode.taskMeta && (
                          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5 text-xs space-y-1">
                            <div className="font-mono text-[10px] uppercase text-[#10B981]">
                              Linked Task Manager Record
                            </div>
                            <div className="text-white font-medium">{inspectedNode.taskMeta.title}</div>
                            <div className="font-mono text-[11px] text-[#D1D5DB]">
                              {inspectedNode.taskMeta.priority} · {inspectedNode.taskMeta.remainingMinutes}m left /{' '}
                              {inspectedNode.taskMeta.estimatedMinutes > 0
                                ? `${inspectedNode.taskMeta.estimatedMinutes}m est`
                                : 'Estimate not recorded'}
                            </div>
                            <div className="font-mono text-[11px] text-[#9CA3AF]">
                              Deadline:{' '}
                              {inspectedNode.taskMeta.deadline === 'Not recorded'
                                ? 'Not recorded'
                                : new Date(inspectedNode.taskMeta.deadline).toLocaleString()}
                              {inspectedNode.taskMeta.isOverdue ? ' (OVERDUE)' : ''}
                            </div>
                          </div>
                        )}

                        {inspectedOutgoing.length > 0 && (
                          <div className="space-y-1.5 pt-2 border-t border-slate-800">
                            <div className="text-[11px] font-mono text-[#9CA3AF]">
                              Outgoing Hyper-Arcs ({inspectedOutgoing.length}):
                            </div>
                            <ul className="space-y-1 text-xs max-h-40 overflow-y-auto pr-1">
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
                                    className="text-left hover:underline truncate mr-2"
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
                        <li
                          key={idx}
                          className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs space-y-1"
                        >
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
                                row.selected ? 'bg-[#8B5CF6] text-white' : 'bg-slate-800 text-[#9CA3AF]'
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
                          <span
                            className={
                              alt.selected
                                ? 'font-semibold text-[#10B981]'
                                : alt.feasible === false
                                ? 'text-rose-300'
                                : 'text-[#9CA3AF]'
                            }
                          >
                            {alt.strategyName}{' '}
                            {alt.selected ? '(Selected)' : alt.feasible === false ? '(Infeasible)' : ''}
                          </span>
                          <span className="font-mono tabular-nums text-[#D1D5DB]">cost {alt.totalCost}</span>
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
