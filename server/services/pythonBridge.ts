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

export interface AStarOutput {
  algorithm: string;
  feasible: boolean;
  recommendedTaskId: string | null;
  recommendedTaskTitle: string | null;
  recommendedSequence: Array<{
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
    stepCost: number;
  }>;
  scheduledSlots: Array<{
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
    stepCost: number;
  }>;
  deferredTasks: Array<{
    taskId: string;
    title: string;
    priority: string;
    taskNature: string;
    durationMin: number;
    reason: string;
  }>;
  estimatedCompletionMin: number;
  totalWorkloadMin: number;
  mandatoryWorkloadMin: number;
  availableMinutes: number;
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
  explanation: string;
}

export interface AOStarOutput {
  algorithm: string;
  rootNode: string;
  chosenStrategy: string;
  selectedActions: string[];
  actionDetails: Array<{
    code: string;
    name: string;
    baseCost: number;
    baseBenefit: number;
  }>;
  solutionGraph: {
    nodes: Array<{ id: string; label: string; type: string; cost: number; actionCode: string | null }>;
    edges: Array<{ from: string; to: string; connector: string; arcCost: number }>;
  };
  alternatives: Array<{
    branchId: string;
    strategyName: string;
    targetNode: string;
    totalCost: number;
    selected: boolean;
  }>;
  totalCost: number;
  netUtility: number;
  iterations: number;
  solved: boolean;
  feedbackApplied?: string[];
  explanation: string;
}

export function runAStarPlanner(payload: unknown): Promise<AStarOutput> {
  return runPythonScript<AStarOutput>('astar_planner.py', payload);
}

export function runAOStarPlanner(payload: unknown): Promise<AOStarOutput> {
  return runPythonScript<AOStarOutput>('aostar_planner.py', payload);
}

// Keep unused import lint clean
void execFileAsync;
