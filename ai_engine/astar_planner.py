#!/usr/bin/env python3
"""
FocusTrace A* Search Daily Schedule & Priority Optimizer.

Implements genuine A* search: f(n) = g(n) + h(n) with heapq priority queue,
state-space search, CRITICAL > HIGH > MEDIUM > LOW priority weighting,
prerequisite constraints, preferred time windows, fixed commitments/sleep
cutoffs, deadline urgency costs, and feasible schedule revision under overload.
"""

from __future__ import annotations
import heapq
import json
import sys
import time
from typing import Any, Dict, FrozenSet, List, Optional, Set, Tuple

PRIORITY_WEIGHT = {
    "CRITICAL": 4.8,
    "HIGH": 3.0,
    "MEDIUM": 1.8,
    "LOW": 1.0,
}

NATURE_DEFERRAL_PENALTY = {
    "MANDATORY": 450.0,
    "CAREER_GOAL": 120.0,
    "HABIT": 80.0,
    "OPTIONAL": 35.0,
}


def compute_free_intervals(
    start_min: int,
    end_min: int,
    commitments: List[Dict[str, Any]],
) -> List[Tuple[int, int]]:
    """Compute available non-overlapping time windows between start_min and end_min."""
    if end_min <= start_min:
        return []
    blocked = []
    for c in commitments:
        cs = max(start_min, int(c.get("startMin", 0)))
        ce = min(end_min, int(c.get("endMin", 0)))
        if ce > cs:
            blocked.append((cs, ce))
    blocked.sort()

    merged: List[Tuple[int, int]] = []
    for s, e in blocked:
        if not merged or s > merged[-1][1]:
            merged.append((s, e))
        else:
            merged[-1] = (merged[-1][0], max(merged[-1][1], e))

    free: List[Tuple[int, int]] = []
    cursor = start_min
    for s, e in merged:
        if s > cursor:
            free.append((cursor, s))
        cursor = max(cursor, e)
    if cursor < end_min:
        free.append((cursor, end_min))
    return free


def allocate_into_free_windows(
    cursor: int,
    duration: int,
    free_windows: List[Tuple[int, int]],
) -> Optional[Tuple[int, int]]:
    """Place a contiguous block of `duration` minutes at or after `cursor`."""
    for ws, we in free_windows:
        effective_start = max(cursor, ws)
        if we - effective_start >= duration:
            return (effective_start, effective_start + duration)
    return None


def fmt_time(minutes_from_midnight: int) -> str:
    m = minutes_from_midnight % (24 * 60)
    hh = m // 60
    mm = m % 60
    return f"{hh:02d}:{mm:02d}"


def run_astar(payload: Dict[str, Any]) -> Dict[str, Any]:
    t0 = time.perf_counter()

    current_time = int(payload.get("currentTimeMin", 540))
    sleep_start = int(payload.get("sleepStartMin", 1410))
    allow_emergency = bool(payload.get("allowEmergencyExtension", False))
    warnings: List[str] = []

    past_sleep_cutoff = sleep_start <= current_time
    if past_sleep_cutoff and allow_emergency:
        warnings.append(
            f"Current time ({fmt_time(current_time)}) is past sleep cutoff ({fmt_time(sleep_start)}); applied 30m emergency recovery horizon."
        )
        sleep_start = current_time + 30
    elif past_sleep_cutoff:
        warnings.append(
            f"Daily sleep cutoff ({fmt_time(sleep_start)}) has already passed ({fmt_time(current_time)}); 0m remains before sleep today."
        )

    commitments = payload.get("fixedCommitments", [])
    raw_tasks = payload.get("tasks", [])

    tasks_by_id: Dict[str, Dict[str, Any]] = {}
    ordered_task_ids: List[str] = []
    precompleted_ids: Set[str] = set()

    raw_feedback = payload.get("historicalFeedback") or {}
    preferred_windows: Dict[str, str] = raw_feedback.get("preferredCategoryWindows") or {}
    delayed_task_ids: Set[str] = set(str(x) for x in (raw_feedback.get("delayedTaskIds") or []))
    recommend_split_ids: Set[str] = set(str(x) for x in (raw_feedback.get("recommendSplitTaskIds") or []))
    max_block_minutes = raw_feedback.get("maxBlockMinutes")
    try:
        max_block_minutes = int(max_block_minutes) if max_block_minutes is not None else None
    except (TypeError, ValueError):
        max_block_minutes = None
    feedback_applied_notes: List[str] = []

    def slot_timeframe_band(minute_of_day: int) -> str:
        hh = (minute_of_day % 1440) // 60
        if 5 <= hh < 12:
            return "morning"
        if 12 <= hh < 17:
            return "afternoon"
        if 17 <= hh < 21:
            return "evening"
        if hh >= 21:
            return "night"
        return "late_night"

    for raw in raw_tasks:
        tid = str(raw["id"])
        if raw.get("completed") or raw.get("status") == "COMPLETED":
            precompleted_ids.add(tid)
            continue

        raw_rem = raw.get("remainingMinutes")
        if raw_rem is not None:
            est = int(raw_rem)
            if est <= 0:
                warnings.append(
                    f"Task '{raw.get('title', tid)}' has 0 remaining minutes while pending; reserved 5m wrap-up block."
                )
                est = 5
        else:
            raw_est = raw.get("estimatedMinutes")
            est = int(raw_est) if raw_est is not None else 30
            if est <= 0:
                warnings.append(
                    f"Task '{raw.get('title', tid)}' had non-positive duration ({est}m); clamped to 5m."
                )
                est = 5
        if est > 480:
            warnings.append(
                f"Task '{raw.get('title', tid)}' exceeded the 480m single-session max ({est}m); capped at 480m."
            )
            est = 480
        elif est > 180:
            warnings.append(
                f"Task '{raw.get('title', tid)}' is a long block ({est}m); schedule protects your full custom duration—consider inserting short recovery breaks."
            )

        if tid in recommend_split_ids or (max_block_minutes is not None and est > max_block_minutes and est >= 60):
            cap = max(25, min(60, max_block_minutes or 45))
            warnings.append(
                f"Historical data suggests '{raw.get('title', tid)}' ({est}m) has lower completion as one block; consider splitting into ~{cap}m subtasks."
            )
            feedback_applied_notes.append(f"Split advisory for {raw.get('title', tid)} ({est}m > {cap}m)")

        pref_s_raw = raw.get("preferredStartTimeMin")
        pref_e_raw = raw.get("preferredEndTimeMin")
        pref_s = int(pref_s_raw) if pref_s_raw is not None else None
        pref_e = int(pref_e_raw) if pref_e_raw is not None else None
        if pref_s is not None and pref_e is not None and pref_e <= pref_s:
            pref_e = min(1440, pref_s + est)

        dl_raw = raw.get("deadlineMin")
        dl_int = int(dl_raw) if dl_raw is not None else None

        task_obj = {
            "id": tid,
            "title": str(raw.get("title", "Untitled Task")),
            "category": str(raw.get("category", "study")),
            "taskNature": str(raw.get("taskNature", "MANDATORY")).upper(),
            "priority": str(raw.get("priority", "MEDIUM")).upper(),
            "duration": est,
            "deadlineMin": dl_int,
            "deadlineLabel": raw.get("deadlineIso") or (fmt_time(dl_int) if dl_int is not None else None),
            "preferredStartMin": pref_s,
            "preferredEndMin": pref_e,
            "preferredWindowLabel": (
                f"{fmt_time(pref_s)}–{fmt_time(pref_e)}"
                if pref_s is not None and pref_e is not None
                else (f"from {fmt_time(pref_s)}" if pref_s is not None else None)
            ),
            "prerequisiteTaskId": raw.get("prerequisiteTaskId"),
        }
        tasks_by_id[tid] = task_obj
        ordered_task_ids.append(tid)

    free_windows = compute_free_intervals(current_time, sleep_start, commitments)
    available_minutes = sum(e - s for s, e in free_windows)
    total_workload_min = sum(t["duration"] for t in tasks_by_id.values())
    mandatory_workload_min = sum(
        t["duration"] for t in tasks_by_id.values() if t["taskNature"] == "MANDATORY"
    )
    total_tasks_processed = len(ordered_task_ids)

    if not ordered_task_ids:
        exec_ms = round((time.perf_counter() - t0) * 1000, 2)
        return {
            "algorithm": "A*",
            "feasible": True,
            "recommendedTaskId": None,
            "recommendedTaskTitle": None,
            "recommendedSequence": [],
            "scheduledSlots": [],
            "priorityRankings": [],
            "deferredTasks": [],
            "estimatedCompletionMin": 0,
            "availableMinutes": available_minutes,
            "totalWorkloadMin": 0,
            "mandatoryWorkloadMin": 0,
            "totalTasksProcessed": 0,
            "suggestedSessionMin": 25,
            "deadlineWarnings": warnings,
            "conflicts": [],
            "feedbackApplied": feedback_applied_notes,
            "alternativeSchedule": None,
            "gCost": 0.0,
            "hCost": 0.0,
            "fCost": 0.0,
            "nodesExpanded": 1,
            "executionTimeMs": exec_ms,
            "explanation": "All scheduled tasks are complete. No further work blocks needed today.",
        }

    # Bound exact state-space branching cleanly if user has huge backlog
    horizon_deferred: List[Dict[str, Any]] = []
    if len(ordered_task_ids) > 12:
        ordered_task_ids.sort(
            key=lambda tid: (
                0 if tasks_by_id[tid]["taskNature"] == "MANDATORY" else 1,
                -PRIORITY_WEIGHT.get(tasks_by_id[tid]["priority"], 1.0),
                tasks_by_id[tid]["deadlineMin"] if tasks_by_id[tid]["deadlineMin"] is not None else 9999,
            )
        )
        overflow_ids = ordered_task_ids[12:]
        ordered_task_ids = ordered_task_ids[:12]
        for oid in overflow_ids:
            ot = tasks_by_id[oid]
            warnings.append(f"Backlog task '{ot['title']}' deferred beyond daily 12-task A* horizon.")
            horizon_deferred.append({
                "taskId": oid,
                "title": ot["title"],
                "priority": ot["priority"],
                "taskNature": ot["taskNature"],
                "durationMin": ot["duration"],
                "deadline": ot["deadlineLabel"],
                "reason": "Deferred beyond 12-task daily A* horizon",
            })

    all_target_set = frozenset(ordered_task_ids)

    def heuristic(remaining_ids: FrozenSet[str], cur_t: int) -> float:
        """Strictly admissible lower bound on remaining cost."""
        if not remaining_ids:
            return 0.0
        min_cost = 0.0
        for tid in remaining_ids:
            t = tasks_by_id[tid]
            pw = PRIORITY_WEIGHT.get(t["priority"], 1.0)
            sched_lb = t["duration"] * 0.4
            if t["deadlineMin"] is not None:
                earliest_finish = cur_t + t["duration"]
                if earliest_finish > t["deadlineMin"]:
                    sched_lb += (earliest_finish - t["deadlineMin"]) * pw * 0.5
            defer_lb = NATURE_DEFERRAL_PENALTY.get(t["taskNature"], 80.0) * pw
            min_cost += min(sched_lb, defer_lb)
        return round(min_cost, 3)

    init_scheduled: FrozenSet[str] = frozenset()
    init_deferred: FrozenSet[str] = frozenset()
    init_h = heuristic(all_target_set, current_time)

    counter = 0
    open_heap: List[Tuple[float, float, int, FrozenSet[str], FrozenSet[str], int, Tuple[Tuple[Any, ...], ...]]] = []
    heapq.heappush(open_heap, (init_h, 0.0, counter, init_scheduled, init_deferred, current_time, ()))
    best_g: Dict[Tuple[FrozenSet[str], FrozenSet[str], int], float] = {
        (init_scheduled, init_deferred, current_time): 0.0
    }

    nodes_expanded = 0
    goal_result = None
    max_expansions = 4500

    while open_heap and nodes_expanded < max_expansions:
        f_val, g_val, _, sched_set, defer_set, cur_t, actions = heapq.heappop(open_heap)
        nodes_expanded += 1

        handled = sched_set | defer_set
        if handled == all_target_set:
            goal_result = (f_val, g_val, sched_set, defer_set, cur_t, actions)
            break

        state_key = (sched_set, defer_set, cur_t)
        if g_val > best_g.get(state_key, float("inf")) + 1e-6:
            continue

        remaining = all_target_set - handled
        done_or_pre = sched_set | frozenset(precompleted_ids)

        for tid in sorted(remaining):
            t = tasks_by_id[tid]
            prereq = t["prerequisiteTaskId"]
            prereq_satisfied = (
                (prereq is None)
                or (prereq in done_or_pre)
                or (prereq not in tasks_by_id)
            )

            pw = PRIORITY_WEIGHT.get(t["priority"], 1.0)
            urgency_mult = 1.35 if tid in delayed_task_ids else 1.0

            # Transition 1: Schedule task in earliest valid window (and also preferred window if ahead)
            if prereq_satisfied:
                candidate_slots: List[Tuple[int, int]] = []
                earliest_slot = allocate_into_free_windows(cur_t, t["duration"], free_windows)
                if earliest_slot is not None:
                    candidate_slots.append(earliest_slot)

                pref_s = t["preferredStartMin"]
                if pref_s is not None and pref_s > cur_t:
                    pref_slot = allocate_into_free_windows(pref_s, t["duration"], free_windows)
                    if pref_slot is not None and pref_slot != earliest_slot:
                        candidate_slots.append(pref_slot)

                for s_min, e_min in candidate_slots:
                    wait_gap = max(0, s_min - cur_t)
                    step_cost = t["duration"] * 0.5 + wait_gap * 0.25

                    # Historical time-of-day completion affinity (keeps step_cost >= t["duration"] * 0.42)
                    pref_band = preferred_windows.get(t["category"])
                    if pref_band and slot_timeframe_band(s_min) == pref_band:
                        step_cost = max(t["duration"] * 0.42, step_cost - min(6.0, t["duration"] * 0.06))
                    elif pref_band and slot_timeframe_band(s_min) != pref_band:
                        step_cost += 2.5

                    # Explicit preferred time window affinity
                    pref_e = t["preferredEndMin"]
                    window_note = "earliest free slot"
                    if pref_s is not None:
                        effective_end = pref_e if pref_e is not None else (pref_s + t["duration"])
                        if s_min >= pref_s and e_min <= effective_end:
                            step_cost = max(t["duration"] * 0.42, step_cost - min(6.0, t["duration"] * 0.06))
                            window_note = f"aligned with preferred window ({t['preferredWindowLabel']})"
                        else:
                            step_cost += 4.5
                            window_note = f"shifted from preferred window ({t['preferredWindowLabel']}) to avoid conflict"

                    # Priority & historical delay ordering cost
                    for other_id in remaining:
                        if other_id != tid:
                            ot = tasks_by_id[other_id]
                            opw = PRIORITY_WEIGHT.get(ot["priority"], 1.0) * (1.35 if other_id in delayed_task_ids else 1.0)
                            if opw > pw * urgency_mult and ot["taskNature"] in ("MANDATORY", "CAREER_GOAL"):
                                step_cost += 18.0 * (opw - pw * urgency_mult)

                    # Deadline tardiness cost
                    if t["deadlineMin"] is not None:
                        dl = t["deadlineMin"]
                        if e_min > dl:
                            step_cost += (e_min - dl) * pw * urgency_mult * 1.5
                        elif dl - e_min < 30:
                            step_cost += 4.0

                    new_sched = sched_set | frozenset([tid])
                    new_g = round(g_val + step_cost, 3)
                    new_rem = remaining - frozenset([tid])
                    new_h = heuristic(new_rem, e_min)
                    new_f = round(new_g + new_h, 3)
                    nkey = (new_sched, defer_set, e_min)

                    if new_g < best_g.get(nkey, float("inf")):
                        best_g[nkey] = new_g
                        counter += 1
                        heapq.heappush(
                            open_heap,
                            (
                                new_f,
                                new_g,
                                counter,
                                new_sched,
                                defer_set,
                                e_min,
                                actions + (("SCHEDULE", tid, s_min, e_min, round(step_cost, 2), window_note),),
                            ),
                        )

            # Transition 2: Defer task to tomorrow's revised schedule
            defer_penalty = NATURE_DEFERRAL_PENALTY.get(t["taskNature"], 80.0) * pw * urgency_mult
            if t["deadlineMin"] is not None and t["deadlineMin"] <= sleep_start:
                defer_penalty += 180.0 * pw
            new_defer = defer_set | frozenset([tid])
            new_g_d = round(g_val + defer_penalty, 3)
            new_rem_d = remaining - frozenset([tid])
            new_h_d = heuristic(new_rem_d, cur_t)
            new_f_d = round(new_g_d + new_h_d, 3)
            nkey_d = (sched_set, new_defer, cur_t)

            if new_g_d < best_g.get(nkey_d, float("inf")):
                best_g[nkey_d] = new_g_d
                counter += 1
                heapq.heappush(
                    open_heap,
                    (
                        new_f_d,
                        new_g_d,
                        counter,
                        sched_set,
                        new_defer,
                        cur_t,
                        actions + (("DEFER", tid, cur_t, cur_t, round(defer_penalty, 2), "capacity deferral"),),
                    ),
                )

    if goal_result is None and open_heap:
        goal_result = heapq.heappop(open_heap)

    scheduled_slots: List[Dict[str, Any]] = []
    deferred_tasks: List[Dict[str, Any]] = list(horizon_deferred)
    conflicts: List[Dict[str, Any]] = []
    recommended_sequence: List[Dict[str, Any]] = []

    final_g = 0.0
    final_f = 0.0

    if goal_result is not None:
        if len(goal_result) == 7:
            final_f, final_g, _, _, _, _, actions = goal_result
        else:
            final_f, final_g, _, _, _, actions = goal_result

        rank_idx = 0
        for act in actions:
            act_type, tid, s_min, e_min, scost = act[:5]
            window_note = act[5] if len(act) > 5 else "scheduled slot"
            t = tasks_by_id[tid]
            if act_type == "SCHEDULE":
                rank_idx += 1
                late_by = 0
                deadline_note = "no fixed deadline"
                if t["deadlineMin"] is not None:
                    if e_min > t["deadlineMin"]:
                        late_by = e_min - t["deadlineMin"]
                        deadline_note = f"overruns deadline by {late_by}m"
                        warnings.append(
                            f"'{t['title']}' finishes at {fmt_time(e_min)}, {late_by}m past deadline ({fmt_time(t['deadlineMin'])})."
                        )
                        conflicts.append({
                            "taskId": tid,
                            "title": t["title"],
                            "type": "DEADLINE_OVERRUN",
                            "minutesOver": late_by,
                        })
                    else:
                        slack = t["deadlineMin"] - e_min
                        deadline_note = f"{slack}m ahead of deadline"

                reason_parts = [
                    f"Rank #{rank_idx}",
                    f"{t['priority']} {t['taskNature'].lower()}",
                    deadline_note,
                    window_note,
                ]
                if t["prerequisiteTaskId"]:
                    reason_parts.append("prerequisite satisfied")
                if tid in delayed_task_ids:
                    reason_parts.append("historically postponed urgency boost")

                slot_dict = {
                    "rank": rank_idx,
                    "taskId": tid,
                    "title": t["title"],
                    "category": t["category"],
                    "priority": t["priority"],
                    "taskNature": t["taskNature"],
                    "durationMin": t["duration"],
                    "startMin": s_min,
                    "endMin": e_min,
                    "startTime": fmt_time(s_min),
                    "endTime": fmt_time(e_min),
                    "deadline": t["deadlineLabel"],
                    "preferredWindow": t["preferredWindowLabel"],
                    "stepCost": scost,
                    "schedulingExplanation": " · ".join(reason_parts),
                }
                scheduled_slots.append(slot_dict)
                recommended_sequence.append(slot_dict)
            else:
                deferred_tasks.append({
                    "taskId": tid,
                    "title": t["title"],
                    "priority": t["priority"],
                    "taskNature": t["taskNature"],
                    "durationMin": t["duration"],
                    "deadline": t["deadlineLabel"],
                    "reason": (
                        "Sleep cutoff passed; 0m remaining today"
                        if past_sleep_cutoff and not allow_emergency
                        else (
                            "Insufficient remaining time before sleep window"
                            if total_workload_min > available_minutes
                            else "Blocked by prerequisite or lower priority under time cap"
                        )
                    ),
                })
                conflicts.append({
                    "taskId": tid,
                    "title": t["title"],
                    "type": "CAPACITY_DEFERRED",
                    "minutesNeeded": t["duration"],
                })

    feasible = len(deferred_tasks) == 0 and total_workload_min <= available_minutes
    next_task = scheduled_slots[0] if scheduled_slots else (
        {
            "taskId": ordered_task_ids[0],
            "title": tasks_by_id[ordered_task_ids[0]]["title"],
            "priority": tasks_by_id[ordered_task_ids[0]]["priority"],
            "durationMin": tasks_by_id[ordered_task_ids[0]]["duration"],
        }
        if ordered_task_ids
        else None
    )

    suggested_session_min = 25
    if next_task:
        dur = int(next_task.get("durationMin", 25))
        upper_cap = max(25, min(180, max_block_minutes)) if max_block_minutes else 480
        suggested_session_min = max(5, min(upper_cap, dur))
        if max_block_minutes and dur > upper_cap:
            feedback_applied_notes.append(
                f"Capped suggested initial block to {suggested_session_min}m based on historical session completion"
            )

    if delayed_task_ids & set(ordered_task_ids):
        feedback_applied_notes.append("Increased urgency weight for repeatedly postponed tasks")

    scheduled_total_min = sum(s["durationMin"] for s in scheduled_slots)

    if feasible:
        explanation = (
            f"A* expanded {nodes_expanded} states (f={final_f:.1f}, g={final_g:.1f}) across {total_tasks_processed} tasks "
            f"and found an optimal schedule fitting {len(scheduled_slots)} tasks ({scheduled_total_min}m) inside {available_minutes}m before sleep."
        )
    elif past_sleep_cutoff and not allow_emergency:
        explanation = (
            f"Sleep cutoff ({fmt_time(sleep_start)}) has passed ({fmt_time(current_time)}); 0m available before sleep. "
            f"A* deferred {len(deferred_tasks)} pending tasks ({total_workload_min}m) to tomorrow's schedule."
        )
    else:
        explanation = (
            f"Capacity alert: remaining workload ({total_workload_min}m) exceeds available time before sleep ({available_minutes}m). "
            f"A* expanded {nodes_expanded} states and built a revised plan fitting {len(scheduled_slots)} priority tasks "
            f"({scheduled_total_min}m) today and rescheduling {len(deferred_tasks)} overflow/lower-priority tasks to tomorrow."
        )

    exec_ms = round((time.perf_counter() - t0) * 1000, 2)

    return {
        "algorithm": "A*",
        "feasible": feasible,
        "recommendedTaskId": next_task["taskId"] if next_task else None,
        "recommendedTaskTitle": next_task["title"] if next_task else None,
        "recommendedSequence": recommended_sequence,
        "scheduledSlots": scheduled_slots,
        "priorityRankings": scheduled_slots,
        "deferredTasks": deferred_tasks,
        "estimatedCompletionMin": scheduled_total_min,
        "totalWorkloadMin": total_workload_min,
        "mandatoryWorkloadMin": mandatory_workload_min,
        "availableMinutes": available_minutes,
        "totalTasksProcessed": total_tasks_processed,
        "suggestedSessionMin": suggested_session_min,
        "deadlineWarnings": warnings,
        "conflicts": conflicts,
        "feedbackApplied": feedback_applied_notes,
        "alternativeSchedule": None if feasible else {
            "todayBlocks": scheduled_slots,
            "rescheduledTomorrow": deferred_tasks,
        },
        "gCost": round(final_g, 2),
        "hCost": round(max(0.0, final_f - final_g), 2),
        "fCost": round(final_f, 2),
        "nodesExpanded": nodes_expanded,
        "executionTimeMs": exec_ms,
        "explanation": explanation,
    }


if __name__ == "__main__":
    raw_input = sys.stdin.read()
    data = json.loads(raw_input) if raw_input.strip() else {}
    result = run_astar(data)
    print(json.dumps(result))
