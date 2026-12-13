# FocusTrace — AO* Intervention Strategy Planner (`ai_engine/aostar_planner.py`)

FocusTrace uses an authentic Python **AO\* AND-OR graph search** (`ai_engine/aostar_planner.py`) to choose the optimal bundle of productivity interventions whenever a user attempts to open a distracting application or requests strategy planning.

## Action Space (`A` – `J`)
- **A**: Gentle reminder banner (`cost=2.0`)
- **B**: Show remaining tasks summary (`cost=3.0`)
- **C**: Motivational career quotation (`cost=2.5`)
- **D**: Suggest highest-priority next task (`cost=3.5`)
- **E**: Temporarily block distracting app (`cost=7.5` — drops at strictness 3–4)
- **F**: Start guided focus session (`cost=5.0`)
- **G**: Prompt to reschedule overloaded tasks (`cost=4.5`)
- **H**: Deadline urgency alert (`cost=4.0`)
- **I**: Quick 25-minute Pomodoro sprint (`cost=4.5`)
- **J**: Late-night sleep protection reminder (`cost=3.0`)

## AND-OR Graph & Cost Revision
- The root problem (`INTERVENE_OPTIMALLY`) decomposes through **OR** strategy branches (`GENTLE_NUDGE`, `BALANCED_COACH`, `STRICT_GUARD`, `DEADLINE_RESCUE`, `SLEEP_SAFEGUARD`) into **AND** subtrees requiring joint execution of specific leaf actions.
- Each branch computes dynamic utility from live context: `strictnessLevel`, `pendingTaskCount`, `overdueCount`, `closestDeadlineMin`, `distractionFrequency`, `remainingWorkMin` vs `availableTimeMin`, `historicalAcceptanceRate`, and `isLateNight`.
- AO* propagates updated hyper-arc costs (`nodeCost + childCost - contextualUtility`) bottom-up and selects the lowest net-cost solution graph (`selectedActions`, `totalCost`, `netUtility`, and inspectable `solutionGraph`).
