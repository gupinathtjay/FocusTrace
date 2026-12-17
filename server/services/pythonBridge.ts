import { execFile } from 'child_process';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

function runPythonScript<T>(scriptName: string, inputPayload: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const scriptPath = path.resolve(process.cwd(), 'ai_engine', scriptName);
    const child = execFile(
      'python3',
      [scriptPath],
      { timeout: 5000, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          return reject(new Error(`Python ${scriptName} failed: ${stderr || err.message}`));
        }
        try {
          resolve(JSON.parse(stdout) as T);
        } catch (parseErr) {
          reject(new Error(`Invalid JSON output from ${scriptName}: ${String(parseErr)}`));
        }
      }
    );

    if (child.stdin) {
      child.stdin.write(JSON.stringify(inputPayload));
      child.stdin.end();
    }
  });
}

export interface AStarSlotOutput {
  rank: number;
  taskId: string;
  title: string;
  category: string;
  priority: string;
  taskNature: string;
  durationMin: number;
  startMin: number;
  endMin: number;
  startTime: string;
  endTime: string;
  deadline: string | null;
  preferredWindow: string | null;
  stepCost: number;
  schedulingExplanation: string;
}

export interface AStarOutput {
  algorithm: string;
  feasible: boolean;
  outdated?: boolean;
  recommendedTaskId: string | null;
  recommendedTaskTitle: string | null;
  recommendedSequence: AStarSlotOutput[];
  scheduledSlots: AStarSlotOutput[];
  priorityRankings: AStarSlotOutput[];
  deferredTasks: Array<{
    taskId: string;
    title: string;
    priority: string;
    taskNature: string;
    durationMin: number;
    deadline?: string | null;
    reason: string;
  }>;
  estimatedCompletionMin: number;
  totalWorkloadMin: number;
  mandatoryWorkloadMin: number;
  availableMinutes: number;
  totalTasksProcessed: number;
  suggestedSessionMin: number;
  deadlineWarnings: string[];
  conflicts: Array<Record<string, unknown>>;
  feedbackApplied?: string[];
  alternativeSchedule: {
    todayBlocks: unknown[];
    rescheduledTomorrow: unknown[];
  } | null;
  gCost: number;
  hCost: number;
  fCost: number;
  nodesExpanded: number;
  executionTimeMs: number;
  explanation: string;
}

export interface AOStarOutput {
  algorithm: string;
  outdated?: boolean;
  strictnessLevel?: number;
  strictnessLabel?: string;
  rootNode: string;
  detectedProblems: Array<{
    code: string;
    title: string;
    severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
    metricSummary: string;
    impact: string;
  }>;
  problemSeveritySummary: string;
  chosenStrategy: string;
  selectedActions: string[];
  actionDetails: Array<{
    code: string;
    name: string;
    category: string;
    description: string;
    baseCost: number;
    baseBenefit: number;
    netGain: number;
  }>;
  stepByStepActionPlan: Array<{
    step: number;
    title: string;
    category: string;
    trigger: string;
    durationOrRule: string;
    expectedBenefit: string;
  }>;
  timeSavingRecommendations: Array<{
    domainOrSource: string;
    currentMin: number;
    recommendedCapMin: number;
    estimatedSavedMin: number;
    action: string;
  }>;
  strategyBreakdown: Array<{
    code: string;
    strategyName: string;
    category: string;
    cost: number;
    benefit: number;
    risk: number;
    netValue: number;
    selected: boolean;
  }>;
  executionPriorityOrder: Array<{
    rank: number;
    actionCode: string;
    title: string;
    priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
    urgencyScore: number;
  }>;
  solutionGraph: {
    nodes: Array<{
      id: string;
      label: string;
      type: string;
      tier?: number;
      cost: number;
      heuristic?: number;
      benefit: number;
      selected: boolean;
      expanded?: boolean;
      solved?: boolean;
      pruned?: boolean;
      pruneReason?: string | null;
      impossible?: boolean;
      parentId?: string | null;
      parentIds?: string[];
      childrenCount?: number;
      selectionStatus?: string;
      explanation?: string;
      actionCode: string | null;
      taskId?: string | null;
      taskMeta?: {
        taskId: string;
        title: string;
        priority: string;
        taskNature: string;
        estimatedMinutes: number;
        completedMinutes: number;
        remainingMinutes: number;
        deadline: string;
        isOverdue: boolean;
        prerequisiteTaskId?: string | null;
      } | null;
      statusNote: string;
    }>;
    edges: Array<{
      from: string;
      to: string;
      connector: string;
      arcCost: number;
      selected: boolean;
      pruned?: boolean;
    }>;
  };
  alternatives: Array<{
    branchId: string;
    strategyName: string;
    targetNode: string;
    totalCost: number;
    netUtility: number;
    selected: boolean;
    feasible?: boolean;
    reason: string;
  }>;
  totalCost: number;
  expectedBenefit: number | null;
  insufficientBenefitData?: boolean;
  netUtility: number;
  nodesEvaluated: number;
  totalNodes?: number;
  iterations: number;
  executionTimeMs: number;
  solved: boolean;
  totalLoggedMin?: number;
  totalRemainingMin?: number;
  taskSummary?: {
    pendingCount: number;
    completedCount: number;
    overdueCount: number;
    criticalCount: number;
    cycleCount: number;
  };
  feedbackApplied?: string[];
  explanation: string;
}

export function runAStarPlanner(payload: unknown): Promise<AStarOutput> {
  return runPythonScript<AStarOutput>('astar_planner.py', payload);
}

export function runAOStarPlanner(payload: unknown): Promise<AOStarOutput> {
  return runPythonScript<AOStarOutput>('aostar_planner.py', payload);
}

void execFileAsync;
