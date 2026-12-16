# FocusTrace Dynamic A* Scheduling Engine (`ai_engine/astar_planner.py`)

## Overview
FocusTrace runs a genuine Python A* search (`f(n) = g(n) + h(n)`) invoked automatically from `server/services/astarScheduler.ts` on task create/edit/complete/delete, focus session completion, or sleep-window changes, as well as manually from the A* Optimizer page (`POST /api/astar/optimize`).

## Key Features & Constraints
- **Priority Weighting**: Supports all 4 priorities — `CRITICAL` (`4.8`), `HIGH` (`3.5`), `MEDIUM` (`2.1`), `LOW` (`1.2`), combined with task nature (`MANDATORY`, `CAREER_GOAL`, `HABIT`, `OPTIONAL`), prerequisite chains (`prerequisiteTaskId`), and deadline slack.
- **Custom Durations (`1–480` min)**: Preserves exact custom durations (including long `241–480m` blocks without clamping to 240m) and clamps wrap-up near-done tasks with `remainingMinutes == 0` to `5m`.
- **Preferred Time Windows**: Honors `preferredStartTimeMin` and `preferredEndTimeMin` with transition alignment and preference-mismatch cost penalties.
- **Honest Past-Sleep Cutoff**: When `currentTimeMin >= sleepStartMin` (and `allowEmergencyExtension` is false), returns `availableMinutes = 0`, `feasible = false`, empty `recommendedSequence`, and defers tasks cleanly rather than fabricating impossible post-sleep slots.
- **Rich Output**: Emits `feasible`, `recommendedTaskId`, `recommendedSequence`, `scheduledSlots`, `priorityRankings` (`rank`, `deadline`, `preferredWindow`, `schedulingExplanation`), `deferredTasks`, `totalTasksProcessed`, `executionTimeMs`, `gCost`, `hCost`, `fCost`, and `nodesExpanded`, persisted as `resultJson` in `AStarPlanningResult`.
