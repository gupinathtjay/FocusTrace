# FocusTrace AO* AND-OR Intervention Strategy Engine (`ai_engine/aostar_planner.py`)

## Overview
FocusTrace runs a genuine AO* search over an explicit AND-OR graph spanning intervention actions `A–J` across **10 productivity strategy categories** (`Focus Mode`, `Strict Distraction Blocking`, `Timed Social Media Sessions`, `Pomodoro`, `Task Prioritization`, `Schedule Restructuring`, `Break Management`, `Deadline Recovery`, `Accountability Reminders`, `Daily Goal Recovery`).

## Engineering Details
- **Multi-Signal Problem Ingestion (`POST /api/aostar/plan`)**: Combines pending/critical/overdue task counts, A* schedule feasibility & deferred count, daily distracting website minutes, exceeded `websiteLimits`, daily goal deficit (`dailyGoalTargetMin - dailyProductiveMin`), distraction frequency, late-night window, and historical intervention effectiveness.
- **Shared-Ancestor AO* Propagation**: `update_ancestors()` uses a change-propagating FIFO queue so shared child nodes (e.g., `OR_FOCUS`) update every parent connector before selecting the optimal strategy root.
- **All 13 Structured Outputs**: Emits `detectedProblems`, `problemSeveritySummary`, `chosenStrategy`, `selectedActions`, `stepByStepActionPlan`, `timeSavingRecommendations`, `strategyBreakdown` (all 10 categories), `executionPriorityOrder`, full interactive `solutionGraph` (`nodes` & `edges` with `selected`/`benefit`/`statusNote`), `alternatives`, `totalCost`, `netUtility`, and `executionTimeMs`.
- **Persistence & Invalidation**: Full JSON is persisted in `AOStarPlanningResult.resultJson` and automatically flagged `outdated = true` whenever tasks, A* schedules, website categories, or website limits change.
