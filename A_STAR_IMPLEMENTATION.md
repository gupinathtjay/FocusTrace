# FocusTrace — A* Schedule & Task Optimizer (`ai_engine/astar_planner.py`)

FocusTrace executes an authentic Python **A\* best-first heuristic search** (`heapq`) via `server/services/pythonBridge.ts` to sequence pending daily tasks and allocate collision-free study/work blocks.

## State-Space Formulation
- **State `(completed_mask, current_min)`**:
  - `completed_mask`: Bitmask of scheduled tasks (`0 .. (1 << N) - 1`).
  - `current_min`: Current scheduled clock time (minutes from midnight).
- **Goal Condition**: All mandatory/selected schedulable tasks included in `completed_mask`, or full feasible prefix before `sleepStartMin`.
- **Action Transition**: Pick an unscheduled pending task `i` whose `prerequisiteTaskId` is already satisfied, advance `current_min` past any overlapping `fixedCommitments` (classes, meetings, breaks), and place a block `[start_min, end_min]`.

## Cost Function $f(n) = g(n) + h(n)$
- **Path Cost $g(n)$**: Combines task duration, priority-weighted waiting penalty (`HIGH` = 1.6, `MEDIUM` = 1.0, `LOW` = 0.6), fixed-commitment delay gaps, and deadline overrun penalties.
- **Admissible Heuristic $h(n)$**: Lower-bound remaining execution minutes plus minimum remaining urgency penalty, guaranteeing optimal lowest-cost sequencing among feasible paths.

## Overload & Unreachable Deadline Handling
When total remaining work exceeds available time before `sleepStartMin` (or fixed commitments block completion):
- `feasible` is set to `false`.
- `deadlineWarnings` identifies tasks whose projected `endMin > deadlineMin`.
- `alternativeSchedule` generates a feasible next-day continuation slate (`tomorrowSuggestedStartMin: 08:00`) alongside today's highest-priority subset so users never receive a broken schedule.
