#!/usr/bin/env python3
"""
FocusTrace AO* Search Intervention & Productivity Strategy Optimizer.

Implements genuine AO* Search over a dynamic, task-driven AND-OR graph:
- Builds OR/AND/LEAF nodes from actual Task Manager records (priorities,
  estimated/completed/remaining durations, deadlines, overdue status, and
  prerequisite dependencies with cycle detection) alongside intervention actions.
- Computes explicit heuristics h(n) and propagates costs bottom-up:
  Cost(AND) = arc_cost + sum(child_costs), Cost(OR) = min(arc_cost + child_cost).
- Enforces distinct Strictness Level 1-4 evaluation weights & feasibility rules.
- Tracks expansion, selection, optimal path, pruning, and impossibility reasons
  for every node so the interactive UI and Node Inspector reflect live algorithm state.
"""

from __future__ import annotations
import json
import sys
import time
from typing import Any, Dict, List, Optional, Set, Tuple

ACTION_CATALOG = {
    "A": {
        "name": "Display Motivational Quotation",
        "category": "Accountability Reminders",
        "description": "Show a contextual motivational quote tailored to current timeframe and career goals.",
        "baseCost": 1.0,
        "baseBenefit": 5.2,
    },
    "B": {
        "name": "Display Pending Task Count",
        "category": "Accountability Reminders",
        "description": "Surface unfinished task count and remaining daily minutes before allowing distraction access.",
        "baseCost": 0.8,
        "baseBenefit": 4.6,
    },
    "C": {
        "name": "Recommend Highest-Priority A* Task",
        "category": "Task Prioritization",
        "description": "Pin the top-ranked priority task with deadline slack and estimated completion block.",
        "baseCost": 1.2,
        "baseBenefit": 8.0,
    },
    "D": {
        "name": "Offer Focused Study Session",
        "category": "Focus Mode",
        "description": "Launch a timer-bound deep focus block matched to custom task duration or Pomodoro rhythm.",
        "baseCost": 1.8,
        "baseBenefit": 9.5,
    },
    "E": {
        "name": "Enable Temporary App & Website Blocking",
        "category": "Strict Distraction Blocking",
        "description": "Enforce strict blocking or timed caps on social media and entertainment sites.",
        "baseCost": 3.4,
        "baseBenefit": 12.2,
    },
    "F": {
        "name": "Set Configurable Follow-up Reminder",
        "category": "Timed Social Media Sessions",
        "description": "Allow a bounded short break window before returning automatically to scheduled tasks.",
        "baseCost": 1.4,
        "baseBenefit": 5.4,
    },
    "G": {
        "name": "Suggest Revised A* Schedule",
        "category": "Schedule Restructuring",
        "description": "Rebalance today's remaining free windows and shift overflow cleanly to preserve sleep.",
        "baseCost": 2.0,
        "baseBenefit": 8.4,
    },
    "H": {
        "name": "Display Deadline Recovery Warning",
        "category": "Deadline Recovery",
        "description": "Trigger urgency alert for critical or overdue tasks approaching their deadline cutoff.",
        "baseCost": 1.3,
        "baseBenefit": 8.6,
    },
    "I": {
        "name": "Offer Restorative Break / Sleep Guard",
        "category": "Break Management",
        "description": "Protect circadian recovery with structured micro-breaks or late-night sleep enforcement.",
        "baseCost": 1.0,
        "baseBenefit": 7.4,
    },
    "J": {
        "name": "Postpone Optional Tasks & Reclaim Daily Goal",
        "category": "Daily Goal Recovery",
        "description": "Defer optional backlog items so core study/work targets stay achievable today.",
        "baseCost": 1.5,
        "baseBenefit": 6.8,
    },
}

STRICTNESS_PROFILES: Dict[int, Dict[str, Any]] = {
    1: {
        "name": "Flexible",
        "label": "Level 1: Flexible",
        "w_workload": 0.7,
        "w_deadline": 0.8,
        "w_priority": 0.8,
        "w_overdue": 1.1,
        "block_friction": 14.0,
        "timed_social_bonus": 3.2,
    },
    2: {
        "name": "Balanced",
        "label": "Level 2: Balanced",
        "w_workload": 1.0,
        "w_deadline": 1.2,
        "w_priority": 1.15,
        "w_overdue": 1.45,
        "block_friction": 5.8,
        "timed_social_bonus": 1.6,
    },
    3: {
        "name": "Disciplined",
        "label": "Level 3: Disciplined",
        "w_workload": 1.35,
        "w_deadline": 1.85,
        "w_priority": 1.65,
        "w_overdue": 2.1,
        "block_friction": 0.4,
        "timed_social_bonus": -2.5,
    },
    4: {
        "name": "Maximum Discipline",
        "label": "Level 4: Maximum Discipline",
        "w_workload": 1.8,
        "w_deadline": 2.5,
        "w_priority": 2.3,
        "w_overdue": 3.0,
        "block_friction": -2.0,
        "timed_social_bonus": -6.0,
    },
}

PRIORITY_RANK = {"CRITICAL": 4, "HIGH": 3, "MEDIUM": 2, "LOW": 1}
PRIORITY_PENALTY_WEIGHT = {"CRITICAL": 3.2, "HIGH": 2.1, "MEDIUM": 1.2, "LOW": 0.5}


class AOStarNode:
    def __init__(
        self,
        node_id: str,
        label: str,
        node_type: str,
        heuristic_cost: float,
        action_code: Optional[str] = None,
        benefit: float = 0.0,
        status_note: str = "",
        tier: int = 0,
        impossible: bool = False,
        impossible_reason: Optional[str] = None,
        task_id: Optional[str] = None,
        task_meta: Optional[Dict[str, Any]] = None,
    ):
        self.node_id = node_id
        self.label = label
        self.node_type = node_type  # ROOT | OR | AND | LEAF
        self.h = round(float(heuristic_cost), 3)
        self.cost = round(float(heuristic_cost), 3)
        self.benefit = round(float(benefit), 3)
        self.status_note = status_note
        self.action_code = action_code
        self.tier = tier
        self.impossible = impossible
        self.impossible_reason = impossible_reason
        self.task_id = task_id
        self.task_meta = task_meta

        self.solved = (node_type == "LEAF") and not impossible
        self.expanded = (node_type == "LEAF")
        self.pruned = False
        self.prune_reason: Optional[str] = impossible_reason if impossible else None
        # connectors: list of (connector_id, connector_label, arc_cost, [child_node_ids])
        self.connectors: List[Tuple[str, str, float, List[str]]] = []
        self.best_connector: Optional[Tuple[str, str, float, List[str]]] = None


def normalize_tasks(raw_tasks: Any) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], Set[str]]:
    """Normalizes incoming Task Manager rows, filtering completed vs pending and detecting dependency cycles."""
    if not isinstance(raw_tasks, list):
        return [], [], set()

    pending: List[Dict[str, Any]] = []
    completed: List[Dict[str, Any]] = []
    by_id: Dict[str, Dict[str, Any]] = {}

    for raw in raw_tasks:
        if not isinstance(raw, dict):
            continue
        tid = str(raw.get("id") or "").strip()
        if not tid:
            continue
        title = str(raw.get("title") or "Untitled Task").strip()
        status = str(raw.get("status") or "PENDING").upper()
        priority = str(raw.get("priority") or "MEDIUM").upper()
        if priority not in PRIORITY_RANK:
            priority = "MEDIUM"
        task_nature = str(raw.get("taskNature") or "MANDATORY").upper()
        category = str(raw.get("category") or "study")

        raw_est = raw.get("estimatedMinutes")
        missing_estimate = raw_est is None or int(raw_est) <= 0
        est_min = max(0, int(raw_est)) if raw_est is not None else 0
        done_min = max(0, int(raw.get("completedMinutes") or 0))
        if raw.get("remainingMinutes") is not None:
            rem_min = max(0, int(raw.get("remainingMinutes") or 0))
        else:
            rem_min = max(0, est_min - done_min)

        deadline_iso = raw.get("deadlineIso") or raw.get("deadline")
        deadline_min = raw.get("deadlineMin")
        minutes_until = raw.get("minutesUntilDeadline")
        is_overdue = bool(raw.get("isOverdue", False))
        if minutes_until is not None and int(minutes_until) < 0 and status != "COMPLETED":
            is_overdue = True

        prereq_id = raw.get("prerequisiteTaskId")
        prereq_id = str(prereq_id).strip() if prereq_id else None

        norm = {
            "id": tid,
            "title": title,
            "description": raw.get("description") or None,
            "status": status,
            "priority": priority,
            "taskNature": task_nature,
            "category": category,
            "estimatedMinutes": est_min,
            "completedMinutes": done_min,
            "remainingMinutes": rem_min,
            "missingEstimate": missing_estimate,
            "deadlineIso": str(deadline_iso) if deadline_iso else None,
            "deadlineMin": int(deadline_min) if deadline_min is not None else None,
            "minutesUntilDeadline": int(minutes_until) if minutes_until is not None else None,
            "isOverdue": is_overdue,
            "prerequisiteTaskId": prereq_id,
            "scheduledDate": raw.get("scheduledDate"),
        }
        by_id[tid] = norm
        if status == "COMPLETED":
            completed.append(norm)
        else:
            pending.append(norm)

    # Detect cyclic dependencies among pending tasks via 3-color DFS (0=unvisited, 1=visiting, 2=visited)
    pending_ids = {t["id"] for t in pending}
    color: Dict[str, int] = {tid: 0 for tid in pending_ids}
    cycle_ids: Set[str] = set()

    for start_id in pending_ids:
        if color[start_id] != 0:
            continue
        stack: List[str] = []
        curr: Optional[str] = start_id
        while curr is not None and curr in pending_ids:
            if color[curr] == 1:
                if curr in stack:
                    idx = stack.index(curr)
                    cycle_ids.update(stack[idx:])
                break
            if color[curr] == 2:
                break
            color[curr] = 1
            stack.append(curr)
            nxt = by_id[curr].get("prerequisiteTaskId")
            curr = nxt if nxt in pending_ids else None
        for node in stack:
            color[node] = 2

    # Sort pending tasks deterministically by actual urgency/priority/remaining effort (never ID order)
    def task_sort_key(t: Dict[str, Any]) -> Tuple[int, int, int, int, str]:
        overdue_rank = 0 if t["isOverdue"] else 1
        prio_rank = -PRIORITY_RANK.get(t["priority"], 2)
        dl_val = t["minutesUntilDeadline"] if t["minutesUntilDeadline"] is not None else (
            t["deadlineMin"] if t["deadlineMin"] is not None else 999999
        )
        nature_rank = 0 if t["taskNature"] == "MANDATORY" else 1
        return (overdue_rank, prio_rank, dl_val, nature_rank, t["title"].lower())

    pending.sort(key=task_sort_key)
    return pending, completed, cycle_ids


def compute_task_heuristic(
    task: Dict[str, Any],
    strictness: int,
    avail_min: int,
    cycle_ids: Set[str],
    pending_by_id: Dict[str, Dict[str, Any]],
) -> Tuple[float, float, str]:
    """
    Explicit AO* task heuristic h(task):
      h = effort_cost + urgency_risk + dependency_friction - progress_credit
    Measured in normalized strategic cost units (bounded >= 0.5).
    """
    profile = STRICTNESS_PROFILES.get(strictness, STRICTNESS_PROFILES[2])
    eff_min = task["remainingMinutes"] if task["remainingMinutes"] > 0 else (30 if task["missingEstimate"] else 5)
    effort_cost = min(10.0, eff_min / 20.0) * profile["w_workload"]

    prio_w = PRIORITY_PENALTY_WEIGHT.get(task["priority"], 1.2)
    dl_until = task.get("minutesUntilDeadline")
    if task["isOverdue"]:
        urgency_cost = 4.2 * profile["w_overdue"] * (prio_w / 2.0)
    elif dl_until is not None and dl_until <= 180:
        slack_ratio = max(0.0, (180 - max(0, dl_until)) / 180.0)
        urgency_cost = (1.5 + 3.0 * slack_ratio) * profile["w_deadline"] * (prio_w / 2.0)
    elif dl_until is not None and dl_until <= avail_min:
        urgency_cost = 1.2 * profile["w_deadline"]
    else:
        urgency_cost = 0.4

    est = max(1, task["estimatedMinutes"] or eff_min)
    done = task["completedMinutes"]
    progress_ratio = min(1.0, done / float(est))
    progress_credit = progress_ratio * 1.4

    dep_friction = 0.0
    dep_note = ""
    prereq = task.get("prerequisiteTaskId")
    if task["id"] in cycle_ids:
        dep_friction = 40.0
        dep_note = "Cyclic dependency detected"
    elif prereq and prereq in pending_by_id:
        dep_friction = 1.6
        dep_note = f"Blocked until '{pending_by_id[prereq]['title']}' finishes"

    h_val = round(max(0.5, effort_cost + urgency_cost + dep_friction - progress_credit), 2)
    benefit_val = round(min(18.0, 4.0 + prio_w * 2.2 + (3.5 if task["isOverdue"] else 0.0) + min(4.0, eff_min / 30.0)), 2)

    dl_desc = (
        "OVERDUE"
        if task["isOverdue"]
        else (f"{dl_until}m left" if dl_until is not None else "No deadline")
    )
    est_desc = f"{task['remainingMinutes']}m remaining" if not task["missingEstimate"] else "Estimate not recorded"
    summary_note = f"{task['priority']} · {est_desc} · {dl_desc}"
    if done > 0:
        summary_note += f" · {done}m logged"
    if dep_note:
        summary_note += f" · {dep_note}"
    return h_val, benefit_val, summary_note


def detect_problems(
    ctx: Dict[str, Any],
    pending_tasks: List[Dict[str, Any]],
    completed_tasks: List[Dict[str, Any]],
    cycle_ids: Set[str],
) -> Tuple[List[Dict[str, Any]], str]:
    has_task_list = isinstance(ctx.get("tasks"), list)
    pending = len(pending_tasks) if has_task_list else int(ctx.get("pendingTaskCount", 0))
    mandatory_pending = (
        sum(1 for t in pending_tasks if t["taskNature"] == "MANDATORY")
        if has_task_list
        else int(ctx.get("mandatoryPending", pending))
    )
    critical_pending = (
        sum(1 for t in pending_tasks if t["priority"] == "CRITICAL")
        if has_task_list
        else int(ctx.get("criticalPending", 0))
    )
    high_pending = sum(1 for t in pending_tasks if t["priority"] == "HIGH") if has_task_list else 0
    overdue_tasks = [t for t in pending_tasks if t["isOverdue"]] if has_task_list else []
    overdue = len(overdue_tasks) if has_task_list else int(ctx.get("overdueCount", 0))

    closest_dl = ctx.get("closestDeadlineMin")
    if has_task_list:
        dl_candidates = [t["minutesUntilDeadline"] for t in pending_tasks if t["minutesUntilDeadline"] is not None]
        if dl_candidates:
            closest_dl = min(dl_candidates)

    distraction_freq = int(ctx.get("distractionFrequency", 0))
    remaining_work = (
        sum(t["remainingMinutes"] for t in pending_tasks)
        if has_task_list
        else int(ctx.get("remainingWorkMin", 0))
    )
    avail_min = int(ctx.get("availableTimeMin", 180))
    acceptance_rate = float(ctx.get("historicalAcceptanceRate", 0.6))
    is_late_night = bool(ctx.get("isLateNight", False))

    astar_summary = ctx.get("astarSummary") or {}
    website_summary = ctx.get("websiteSummary") or {}
    distracting_web_min = int(website_summary.get("distractingMin", 0))
    social_web_min = int(website_summary.get("socialMediaMin", 0))
    exceeded_limits = website_summary.get("exceededLimits") or []
    daily_goal_target = int(ctx.get("dailyGoalTargetMin", 180))
    daily_productive_min = int(ctx.get("dailyProductiveMin", 0))
    has_telemetry = bool(ctx.get("hasActivityTelemetry", daily_productive_min > 0 or len(completed_tasks) > 0))

    problems: List[Dict[str, Any]] = []

    if cycle_ids:
        cycle_titles = ", ".join(t["title"] for t in pending_tasks if t["id"] in cycle_ids)[:120]
        problems.append({
            "code": "DEPENDENCY_CYCLE",
            "title": "Circular Task Dependency Deadlock",
            "severity": "CRITICAL",
            "metricSummary": f"{len(cycle_ids)} task(s) locked in prerequisite cycle: {cycle_titles}",
            "impact": "Cyclic prerequisite links make sequential completion impossible until a link is removed.",
        })

    if critical_pending > 0 or overdue > 0 or (closest_dl is not None and int(closest_dl) <= 180):
        sev = "CRITICAL" if (overdue > 0 or critical_pending > 0) else "HIGH"
        if overdue_tasks:
            top_names = ", ".join(t["title"] for t in overdue_tasks[:2])
            dl_summary = f"{overdue} overdue ({top_names}), {critical_pending} critical, {high_pending} high-priority"
        else:
            dl_str = f"{closest_dl}m" if closest_dl is not None else "Not recorded"
            dl_summary = f"{critical_pending} critical, {overdue} overdue, closest deadline {dl_str}"
        problems.append({
            "code": "DEADLINE_PRESSURE",
            "title": "Critical / Overdue Task Pressure",
            "severity": sev,
            "metricSummary": dl_summary,
            "impact": "High risk of missing mandatory milestones without immediate single-task execution.",
        })

    astar_deferred = int(astar_summary.get("deferredCount", 0))
    if pending > 0 and (remaining_work > max(30, avail_min) or (astar_summary and astar_summary.get("feasible") is False)):
        problems.append({
            "code": "CAPACITY_OVERLOAD",
            "title": "Schedule Capacity Overload",
            "severity": "HIGH" if remaining_work > avail_min + 60 else "MEDIUM",
            "metricSummary": f"{remaining_work}m remaining across {pending} task(s) vs {avail_min}m available ({astar_deferred} deferred in A*)",
            "impact": "Unprioritized work will spill past sleep target unless optional items are deferred or split.",
        })

    missing_est_tasks = [t for t in pending_tasks if t["missingEstimate"]]
    if missing_est_tasks:
        names = ", ".join(t["title"] for t in missing_est_tasks[:2])
        problems.append({
            "code": "MISSING_ESTIMATES",
            "title": "Tasks Missing Duration Estimates",
            "severity": "LOW",
            "metricSummary": f"{len(missing_est_tasks)} pending task(s) have no duration estimate ({names})",
            "impact": "Heuristic workload accuracy improves once estimated minutes are set in Task Manager.",
        })

    if len(exceeded_limits) > 0:
        domains_str = ", ".join(str(x.get("domain", "")) for x in exceeded_limits[:3])
        problems.append({
            "code": "WEBSITE_LIMIT_EXCEEDED",
            "title": "Website Usage Limit Exceeded",
            "severity": "CRITICAL",
            "metricSummary": f"Exceeded on {domains_str} ({len(exceeded_limits)} site limit(s))",
            "impact": "Distracting domains surpassed configured daily time budget.",
        })
    elif distracting_web_min >= 30 or distraction_freq >= 3 or social_web_min >= 20:
        problems.append({
            "code": "DISTRACTION_DRAIN",
            "title": "Elevated Digital Distraction Drain",
            "severity": "HIGH" if distracting_web_min >= 60 or distraction_freq >= 5 else "MEDIUM",
            "metricSummary": f"{distracting_web_min}m distracting sites ({social_web_min}m social), {distraction_freq} interruptions",
            "impact": "Context switching erodes deep focus velocity and increases completion delays.",
        })

    if daily_goal_target > 0 and pending > 0 and daily_productive_min < daily_goal_target * 0.5:
        logged_label = (
            f"{daily_productive_min}m logged vs {daily_goal_target}m daily target"
            if (has_telemetry or daily_productive_min > 0)
            else f"Productive time not yet recorded vs {daily_goal_target}m daily target"
        )
        problems.append({
            "code": "DAILY_GOAL_DEFICIT",
            "title": "Daily Productive Goal Deficit",
            "severity": "MEDIUM",
            "metricSummary": logged_label,
            "impact": "Additional focused blocks required today to stay aligned with career study/work goal.",
        })

    if is_late_night and pending > 0:
        problems.append({
            "code": "LATE_NIGHT_EXHAUSTION",
            "title": "Late-Night Fatigue & Sleep Window Risk",
            "severity": "HIGH",
            "metricSummary": f"Active between 00:00–05:00 with {mandatory_pending} mandatory task(s) left",
            "impact": "Continuing unstructured screen use harms tomorrow's Wake-up Discipline and retention.",
        })

    if acceptance_rate < 0.45 and distraction_freq >= 2 and pending > 0:
        problems.append({
            "code": "LOW_FOCUS_ADHERENCE",
            "title": "Low Historical Intervention Follow-Through",
            "severity": "MEDIUM",
            "metricSummary": f"{round(acceptance_rate * 100)}% positive response rate across recent triggers",
            "impact": "Soft reminders alone are frequently dismissed; stricter guardrails improve return-to-focus.",
        })

    if pending == 0 and has_task_list:
        if len(completed_tasks) > 0:
            summary = f"All {len(completed_tasks)} scheduled task(s) completed — no active workload bottlenecks."
        else:
            summary = "No pending tasks recorded in Task Manager."
    elif not problems:
        summary = "No severe bottlenecks detected — maintaining structured preventative focus reinforcement."
    else:
        crit_n = sum(1 for p in problems if p["severity"] == "CRITICAL")
        high_n = sum(1 for p in problems if p["severity"] == "HIGH")
        summary = f"Detected {len(problems)} bottleneck(s): {crit_n} critical, {high_n} high-priority constraints."

    return problems, summary


def build_and_or_graph(
    ctx: Dict[str, Any],
) -> Tuple[Dict[str, AOStarNode], List[str], List[Dict[str, Any]], str, List[Dict[str, Any]], List[Dict[str, Any]], Set[str]]:
    strictness = int(ctx.get("strictnessLevel", 2))
    strictness = max(1, min(4, strictness))
    profile = STRICTNESS_PROFILES[strictness]

    raw_tasks = ctx.get("tasks")
    has_task_list = isinstance(raw_tasks, list)
    pending_tasks, completed_tasks, cycle_ids = normalize_tasks(raw_tasks)
    pending_by_id = {t["id"]: t for t in pending_tasks}

    pending_count = len(pending_tasks) if has_task_list else int(ctx.get("pendingTaskCount", 0))
    mandatory_pending = (
        sum(1 for t in pending_tasks if t["taskNature"] == "MANDATORY")
        if has_task_list
        else int(ctx.get("mandatoryPending", pending_count))
    )
    critical_pending = (
        sum(1 for t in pending_tasks if t["priority"] == "CRITICAL")
        if has_task_list
        else int(ctx.get("criticalPending", 0))
    )
    overdue_count = (
        sum(1 for t in pending_tasks if t["isOverdue"])
        if has_task_list
        else int(ctx.get("overdueCount", 0))
    )
    closest_deadline_min = ctx.get("closestDeadlineMin")
    if has_task_list:
        dls = [t["minutesUntilDeadline"] for t in pending_tasks if t["minutesUntilDeadline"] is not None]
        if dls:
            closest_deadline_min = min(dls)

    distraction_freq = int(ctx.get("distractionFrequency", 1))
    remaining_work_min = (
        sum(t["remainingMinutes"] for t in pending_tasks)
        if has_task_list
        else int(ctx.get("remainingWorkMin", 60))
    )
    available_time_min = int(ctx.get("availableTimeMin", 180))
    acceptance_rate = float(ctx.get("historicalAcceptanceRate", 0.5))
    is_late_night = bool(ctx.get("isLateNight", False))

    website_summary = ctx.get("websiteSummary") or {}
    exceeded_limits = website_summary.get("exceededLimits") or []
    distracting_web_min = int(website_summary.get("distractingMin", 0))

    feedback = ctx.get("historicalFeedback") or {}
    min_sample = max(1, int(feedback.get("minSampleThreshold", 3)))
    strategy_stats: Dict[str, Dict[str, Any]] = feedback.get("strategyStats") or {}
    blocking_override_rate = feedback.get("blockingOverrideRate")
    blocking_samples = int(feedback.get("blockingSamples", 0))
    quote_focus_rate = feedback.get("quotePlusFocusConversionRate")
    quote_focus_samples = int(feedback.get("quoteFocusSamples", 0))
    deadline_warn_rate = feedback.get("deadlineWarningConversionRate")
    deadline_warn_samples = int(feedback.get("deadlineWarningSamples", 0))
    feedback_notes: List[str] = []

    problems, problem_summary = detect_problems(ctx, pending_tasks, completed_tasks, cycle_ids)
    urgent_deadline = (
        critical_pending > 0
        or overdue_count > 0
        or (closest_deadline_min is not None and int(closest_deadline_min) <= 180)
    )
    overloaded = pending_count > 0 and (remaining_work_min > max(30, available_time_min))
    no_pending_work = (pending_count == 0)

    def strategy_bonus_cost(strategy_name: str) -> float:
        stat = strategy_stats.get(strategy_name)
        if not stat:
            return 0.0
        n = int(stat.get("sampleSize", 0))
        if n < min_sample:
            return 0.0
        rate = stat.get("successRate")
        if rate is None:
            return 0.0
        confidence_weight = min(1.0, n / float(max(min_sample, 10)))
        return round((0.5 - float(rate)) * 4.5 * confidence_weight, 3)

    def leaf_cost(code: str) -> Tuple[float, float, str]:
        meta = ACTION_CATALOG[code]
        val = float(meta["baseBenefit"])
        friction = float(meta["baseCost"])
        note = meta["category"]

        if code == "A":
            val += 1.5 + (1.0 - acceptance_rate) * 1.2
            if quote_focus_samples >= min_sample and quote_focus_rate is not None and quote_focus_rate >= 0.5:
                val += 1.2 * min(1.0, quote_focus_samples / 10.0)
                note = "High conversion when paired with focus session"
        elif code == "B":
            val += min(4.0, pending_count * 0.7)
            note = f"Surfaces {pending_count} pending item(s)"
        elif code == "C":
            top_task = pending_tasks[0]["title"] if pending_tasks else (ctx.get("astarSummary") or {}).get("recommendedTaskTitle")
            val += (3.8 * profile["w_priority"]) if (mandatory_pending > 0 or critical_pending > 0) else 0.5
            note = f"Targets '{top_task}'" if top_task else "No pending tasks to pin"
        elif code == "D":
            val += (3.8 * profile["w_workload"]) if (mandatory_pending > 0 or critical_pending > 0) else 0.6
            if quote_focus_samples >= min_sample and quote_focus_rate is not None and quote_focus_rate >= 0.5:
                val += 1.8 * min(1.0, quote_focus_samples / 10.0)
                feedback_notes.append(
                    f"Boosted Quote+Focus Session utility ({round(quote_focus_rate * 100)}% over n={quote_focus_samples})"
                )
            if is_late_night:
                friction += 4.5
                note = "Penalized during late-night sleep guard"
        elif code == "E":
            if len(exceeded_limits) > 0:
                val += 4.5
                note = f"Enforces exceeded limits ({len(exceeded_limits)} domain(s))"
            if strictness == 1:
                friction += profile["block_friction"]
            elif strictness == 2:
                friction += (
                    profile["block_friction"]
                    if (distraction_freq < 3 and distracting_web_min < 30 and len(exceeded_limits) == 0)
                    else 2.0
                )
            elif strictness == 3:
                val += 3.8 + min(4.0, distraction_freq * 0.8)
            else:
                val += 6.5 + min(5.0, distraction_freq * 1.0)
            if (
                blocking_samples >= min_sample
                and blocking_override_rate is not None
                and blocking_override_rate > 0.55
                and strictness < 4
            ):
                friction += 3.5 * min(1.0, blocking_samples / 10.0)
                feedback_notes.append(
                    f"Adjusted soft blocking friction due to {round(blocking_override_rate * 100)}% override rate (n={blocking_samples})"
                )
            if is_late_night:
                val += 2.0
        elif code == "F":
            val += profile["timed_social_bonus"]
            if strictness >= 3:
                friction += 3.0 * (strictness - 2)
            note = "Timed access gate with follow-up reminder"
        elif code == "G":
            val += (5.8 * profile["w_workload"]) if overloaded else 1.2
            note = "Restructures free slots before sleep"
        elif code == "H":
            val += (6.4 * profile["w_deadline"]) if urgent_deadline else 0.4
            if deadline_warn_samples >= min_sample and deadline_warn_rate is not None and deadline_warn_rate >= 0.45:
                val += 2.0 * min(1.0, deadline_warn_samples / 10.0)
                feedback_notes.append(
                    f"Prioritized deadline warning ({round(deadline_warn_rate * 100)}% conversion, n={deadline_warn_samples})"
                )
            if not urgent_deadline:
                friction += 3.5
            note = "Escalates deadline recovery" if urgent_deadline else "Low urgency headroom"
        elif code == "I":
            if is_late_night:
                val += 9.5
                note = "Protects sleep window (00:00–05:00)"
            else:
                val += 1.4 if remaining_work_min >= 180 else 0.0
                friction += 5.5
        elif code == "J":
            val += 4.8 if overloaded else 0.8
            note = "Frees capacity by deferring optional backlog"

        cost = round(max(0.5, 16.0 + friction - val), 3)
        return cost, round(max(0.0, val), 2), note

    nodes: Dict[str, AOStarNode] = {}
    for code, meta in ACTION_CATALOG.items():
        c_val, b_val, note = leaf_cost(code)
        nodes[code] = AOStarNode(
            code,
            meta["name"],
            "LEAF",
            c_val,
            action_code=code,
            benefit=b_val,
            status_note=note,
            tier=3,
        )

    # Real Task Manager Leaf Nodes & Prerequisite AND Chains (capped at 6 top tasks for crisp graph legibility)
    task_leaf_ids: List[str] = []
    solvable_task_leaf_ids: List[str] = []
    urgent_task_node_ids: List[str] = []
    quick_task_node_ids: List[str] = []
    task_id_to_node_id: Dict[str, str] = {}

    if pending_tasks:
        top_tasks = pending_tasks[:6]
        for t in top_tasks:
            node_id = f"TASK_{t['id'][:8]}"
            while node_id in nodes:
                node_id = f"{node_id}_x"
            h_val, b_val, t_note = compute_task_heuristic(
                t, strictness, available_time_min, cycle_ids, pending_by_id
            )
            in_cycle = t["id"] in cycle_ids
            task_meta = {
                "taskId": t["id"],
                "title": t["title"],
                "priority": t["priority"],
                "taskNature": t["taskNature"],
                "estimatedMinutes": t["estimatedMinutes"],
                "completedMinutes": t["completedMinutes"],
                "remainingMinutes": t["remainingMinutes"],
                "deadline": t["deadlineIso"] or "Not recorded",
                "isOverdue": t["isOverdue"],
                "prerequisiteTaskId": t["prerequisiteTaskId"],
            }
            nodes[node_id] = AOStarNode(
                node_id,
                f"Task: {t['title']}",
                "LEAF",
                h_val,
                action_code=None,
                benefit=b_val,
                status_note=t_note,
                tier=3,
                impossible=in_cycle,
                impossible_reason=(
                    f"Cyclic dependency on task '{t['title']}' cannot be resolved sequentially."
                    if in_cycle
                    else None
                ),
                task_id=t["id"],
                task_meta=task_meta,
            )
            task_leaf_ids.append(node_id)
            task_id_to_node_id[t["id"]] = node_id
            if not in_cycle:
                solvable_task_leaf_ids.append(node_id)
                if t["isOverdue"] or t["priority"] in ("CRITICAL", "HIGH") or t["taskNature"] == "MANDATORY":
                    urgent_task_node_ids.append(node_id)
                if not t["isOverdue"] and t["remainingMinutes"] <= 45:
                    quick_task_node_ids.append(node_id)

        # Build prerequisite AND chain node if a top task depends on another visible pending task without cycles
        dep_chain_ids: List[str] = []
        for t in top_tasks:
            if t["id"] in cycle_ids:
                continue
            prereq = t.get("prerequisiteTaskId")
            if prereq and prereq in task_id_to_node_id and prereq not in cycle_ids:
                p_nid = task_id_to_node_id[prereq]
                t_nid = task_id_to_node_id[t["id"]]
                dep_nid = f"AND_DEP_{t['id'][:6]}"
                if dep_nid not in nodes:
                    nodes[dep_nid] = AOStarNode(
                        dep_nid,
                        f"Sequence: {pending_by_id[prereq]['title']} -> {t['title']}",
                        "AND",
                        round((nodes[p_nid].h + nodes[t_nid].h) * 0.9, 2),
                        status_note=f"Enforces prerequisite '{pending_by_id[prereq]['title']}' before '{t['title']}'",
                        tier=2,
                    )
                    nodes[dep_nid].connectors = [(f"CONN_{dep_nid}", "AND", 0.3, [p_nid, t_nid])]
                    dep_chain_ids.append(dep_nid)

        primary_pool = solvable_task_leaf_ids if solvable_task_leaf_ids else task_leaf_ids
        if not urgent_task_node_ids:
            urgent_task_node_ids = primary_pool[:2]
        if not quick_task_node_ids:
            quick_task_node_ids = [primary_pool[0]]

        nodes["OR_TASK_QUEUE"] = AOStarNode(
            "OR_TASK_QUEUE",
            f"Task Queue Execution ({len(pending_tasks)} Pending)",
            "OR",
            nodes[primary_pool[0]].h,
            status_note="Selects priority task execution, dependency sequence, or urgent batch",
            tier=2,
        )
        queue_options: List[Tuple[str, str, float, List[str]]] = []
        if dep_chain_ids:
            queue_options.append(("OPT_DEP_CHAIN", "OR", 0.2, [dep_chain_ids[0]]))
        batch_children = urgent_task_node_ids[:3]
        if len(batch_children) >= 2:
            nodes["AND_URGENT_TASKS"] = AOStarNode(
                "AND_URGENT_TASKS",
                f"Complete {len(batch_children)} Urgent / Mandatory Tasks",
                "AND",
                round(sum(nodes[cid].h for cid in batch_children) * 0.55, 2),
                status_note="Executes all urgent & high-priority Task Manager obligations",
                tier=2,
            )
            nodes["AND_URGENT_TASKS"].connectors = [
                ("CONN_URGENT_TASKS", "AND", 0.4, batch_children)
            ]
            queue_options.append(("OPT_SINGLE_TASK", "OR", 0.6 if strictness <= 2 else 2.4, [primary_pool[0]]))
            queue_options.append(("OPT_BATCH_TASKS", "OR", 0.2 if strictness >= 3 or urgent_deadline else 3.0, ["AND_URGENT_TASKS"]))
        else:
            queue_options.append(("OPT_SINGLE_TASK", "OR", 0.4, [primary_pool[0]]))

        cycle_leaf_ids = [task_id_to_node_id[tid] for tid in cycle_ids if tid in task_id_to_node_id]
        if cycle_leaf_ids and solvable_task_leaf_ids:
            queue_options.append(("OPT_CYCLE_BLOCKED", "OR", 50.0, [cycle_leaf_ids[0]]))

        nodes["OR_TASK_QUEUE"].connectors = queue_options

    # Subgoal AND/OR nodes
    nodes["AND_DE"] = AOStarNode(
        "AND_DE",
        "Focus Mode + Strict Distraction Blocking",
        "AND",
        round((nodes["D"].h + nodes["E"].h) * 0.85, 2),
        benefit=nodes["D"].benefit + nodes["E"].benefit,
        status_note="Combines Focus Session (D) and Blocking (E)",
        tier=2,
    )
    nodes["AND_DE"].connectors = [("C_DE", "AND", 0.5, ["D", "E"])]

    block_arc_cost = 0.6 if (strictness >= 3 or len(exceeded_limits) > 0) else 3.2
    if blocking_samples >= min_sample and blocking_override_rate is not None and blocking_override_rate > 0.6 and strictness == 3:
        block_arc_cost += 1.5

    nodes["OR_FOCUS"] = AOStarNode(
        "OR_FOCUS",
        "Focus Enforcement & Access Control",
        "OR",
        min(nodes["D"].h, nodes["E"].h),
        status_note="Selects Focus Session (D), Blocking (E), or Both",
        tier=2,
    )
    nodes["OR_FOCUS"].connectors = [
        ("OPT_SESSION", "OR", 0.4 if strictness <= 2 else 3.5, ["D"]),
        ("OPT_BLOCK", "OR", block_arc_cost, ["E"]),
        ("OPT_BOTH", "OR", 0.3 if (strictness >= 3 or len(exceeded_limits) > 0) else 4.2, ["AND_DE"]),
    ]

    nodes["AND_HGJ"] = AOStarNode(
        "AND_HGJ",
        "Deadline Recovery + Schedule Restructuring + Daily Goal Recovery",
        "AND",
        round((nodes["H"].h + nodes["G"].h + nodes["J"].h) * 0.8, 2),
        benefit=nodes["H"].benefit + nodes["G"].benefit + nodes["J"].benefit,
        status_note="Full overload & deadline recovery bundle",
        tier=2,
    )
    nodes["AND_HGJ"].connectors = [("C_HGJ", "AND", 0.5, ["H", "G", "J"])]

    nodes["OR_TRIAGE"] = AOStarNode(
        "OR_TRIAGE",
        "Deadline & Schedule Recovery Triage",
        "OR",
        min(nodes["H"].h, nodes["G"].h),
        status_note="Evaluates Deadline Recovery (H) vs Rescheduling (G) vs Combined",
        tier=2,
    )
    nodes["OR_TRIAGE"].connectors = [
        ("OPT_DEADLINE", "OR", 0.6 if urgent_deadline else 3.5, ["H"]),
        ("OPT_REVISE", "OR", 0.6 if overloaded else 3.5, ["G"]),
        ("OPT_OVERLOAD", "OR", 0.2 if (overloaded and urgent_deadline) else 3.0, ["AND_HGJ"]),
    ]

    # Strictness-sensitive feasibility & arc weighting on top-level strategies
    gentle_impossible = (
        strictness == 4
        and (critical_pending > 0 or overdue_count > 0 or mandatory_pending > 0 or len(exceeded_limits) > 0)
    )
    gentle_impossible_reason = (
        "Violates Level 4 (Maximum Discipline) constraint: passive reminders/timed social breaks cannot resolve active mandatory or overdue obligations."
        if gentle_impossible
        else None
    )

    gentle_arc = (
        (0.4 if strictness == 1 else (7.5 if strictness == 2 else (18.0 if strictness == 3 else 150.0)))
        + (5.5 if (urgent_deadline or len(exceeded_limits) > 0) else 0.0)
        + strategy_bonus_cost("Gentle Strategy")
    )
    moderate_arc = (
        (0.5 if strictness == 2 else (3.5 if strictness == 1 else (5.0 if strictness == 3 else 14.0)))
        + strategy_bonus_cost("Moderate Strategy")
    )
    strict_arc = (
        (0.4 if (strictness == 3 or (strictness == 2 and urgent_deadline and len(exceeded_limits) > 0)) else (8.5 if strictness == 1 else (4.2 if strictness == 2 else 3.2)))
        + strategy_bonus_cost("Strict Strategy")
    )
    deep_arc = (
        (0.2 if strictness == 4 else (14.0 if strictness == 1 else (9.5 if strictness == 2 else 4.2)))
        + strategy_bonus_cost("Deep Focus Strategy")
    )
    late_arc = (0.2 if is_late_night else 25.0) + strategy_bonus_cost("Late-Night Sleep Guard")

    gentle_children = ["A", "B", "F"] + ([quick_task_node_ids[0]] if quick_task_node_ids else [])
    moderate_children = ["A", "B", "C", "OR_FOCUS"] + (["OR_TASK_QUEUE"] if task_leaf_ids else [])
    strict_children = ["A", "C", "OR_FOCUS", "OR_TRIAGE"] + (["OR_TASK_QUEUE"] if task_leaf_ids else [])
    deep_children = ["C", "AND_DE", "OR_TRIAGE"] + (["OR_TASK_QUEUE"] if task_leaf_ids else [])
    late_children = ["A", "I", "G", "J"] + ([primary_pool[0]] if pending_tasks else [])

    nodes["STRAT_GENTLE"] = AOStarNode(
        "STRAT_GENTLE",
        "Gentle Awareness & Timed Access Strategy",
        "AND",
        999.0 if gentle_impossible else round(sum(nodes[c].h for c in gentle_children) * 0.85, 2),
        status_note="Non-intrusive reminders + optional timed social window",
        tier=1,
        impossible=gentle_impossible,
        impossible_reason=gentle_impossible_reason,
    )
    nodes["STRAT_GENTLE"].connectors = [("CONN_GENTLE", "AND", gentle_arc, gentle_children)]

    nodes["STRAT_MODERATE"] = AOStarNode(
        "STRAT_MODERATE",
        "Moderate Guided Focus & Pomodoro Strategy",
        "AND",
        round(sum(nodes[c].h for c in moderate_children) * 0.72, 2),
        status_note="Prioritized task + guided focus timer",
        tier=1,
    )
    nodes["STRAT_MODERATE"].connectors = [("CONN_MODERATE", "AND", moderate_arc, moderate_children)]

    nodes["STRAT_STRICT"] = AOStarNode(
        "STRAT_STRICT",
        "Strict Priority, Blocking & Deadline Recovery",
        "AND",
        round(sum(nodes[c].h for c in strict_children) * 0.68, 2),
        status_note="Blocks distractions when urgent deadlines or limits trigger",
        tier=1,
    )
    nodes["STRAT_STRICT"].connectors = [("CONN_STRICT", "AND", strict_arc, strict_children)]

    nodes["STRAT_DEEP_FOCUS"] = AOStarNode(
        "STRAT_DEEP_FOCUS",
        "Deep Focus Lock-In & Overload Protection",
        "AND",
        round(sum(nodes[c].h for c in deep_children) * 0.65, 2),
        status_note="Enforces session + blocking + full deadline/backlog triage",
        tier=1,
    )
    nodes["STRAT_DEEP_FOCUS"].connectors = [("CONN_DEEP", "AND", deep_arc, deep_children)]

    nodes["STRAT_LATE_NIGHT"] = AOStarNode(
        "STRAT_LATE_NIGHT",
        "Late-Night Break & Sleep Recovery Strategy",
        "AND",
        round(sum(nodes[c].h for c in late_children) * 0.8, 2),
        status_note="Protects sleep window when active past midnight",
        tier=1,
    )
    nodes["STRAT_LATE_NIGHT"].connectors = [("CONN_LATE", "AND", late_arc, late_children)]

    dedup_notes = list(dict.fromkeys(feedback_notes))
    if any(int((strategy_stats.get(k) or {}).get("sampleSize", 0)) >= min_sample for k in strategy_stats):
        dedup_notes.append(f"Applied confidence-weighted historical strategy weights (min sample n={min_sample})")
    if no_pending_work and has_task_list:
        dedup_notes.append("No active pending tasks in Task Manager — preventative maintenance graph evaluated.")

    root_h = min(
        nodes[s].h
        for s in ("STRAT_GENTLE", "STRAT_MODERATE", "STRAT_STRICT", "STRAT_DEEP_FOCUS", "STRAT_LATE_NIGHT")
    )
    nodes["ROOT"] = AOStarNode(
        "ROOT",
        "Optimal Productivity & Intervention Plan"
        if not no_pending_work
        else "Workspace Maintenance Plan (No Pending Tasks)",
        "ROOT",
        round(root_h, 2),
        status_note=f"OR-selection across 5 composite strategy branches at {profile['label']}",
        tier=0,
    )
    nodes["ROOT"].connectors = [
        ("BRANCH_GENTLE", "Gentle Strategy", 0.0, ["STRAT_GENTLE"]),
        ("BRANCH_MODERATE", "Moderate Strategy", 0.0, ["STRAT_MODERATE"]),
        ("BRANCH_STRICT", "Strict Strategy", 0.0, ["STRAT_STRICT"]),
        ("BRANCH_DEEP", "Deep Focus Strategy", 0.0, ["STRAT_DEEP_FOCUS"]),
        ("BRANCH_LATE_NIGHT", "Late-Night Sleep Guard", 0.0, ["STRAT_LATE_NIGHT"]),
    ]

    return nodes, dedup_notes, problems, problem_summary, pending_tasks, completed_tasks, cycle_ids


def build_10_strategy_breakdown(
    ctx: Dict[str, Any],
    unique_actions: List[str],
    chosen_branch: str,
) -> List[Dict[str, Any]]:
    strictness = int(ctx.get("strictnessLevel", 2))
    overloaded = int(ctx.get("remainingWorkMin", 60)) > max(30, int(ctx.get("availableTimeMin", 180)))
    overdue = int(ctx.get("overdueCount", 0)) > 0 or int(ctx.get("criticalPending", 0)) > 0
    is_late_night = bool(ctx.get("isLateNight", False))
    website_summary = ctx.get("websiteSummary") or {}
    exceeded = len(website_summary.get("exceededLimits") or []) > 0
    distracting_min = int(website_summary.get("distractingMin", 0))
    daily_goal_target = int(ctx.get("dailyGoalTargetMin", 180))
    daily_prod_min = int(ctx.get("dailyProductiveMin", 0))
    goal_deficit = daily_goal_target > 0 and daily_prod_min < daily_goal_target

    act_set = set(unique_actions)

    specs = [
        ("FOCUS_MODE", "Focus Mode Timer Lock", "Focus Mode", 2.0, 9.5 + (2.0 if strictness >= 2 else 0.0), 1.0, "D" in act_set),
        ("STRICT_BLOCKING", "Strict Distraction Blocking", "Strict Distraction Blocking", 3.4, 10.5 + (3.5 if exceeded or strictness >= 3 else 0.0), 2.5 if strictness == 1 else 1.2, "E" in act_set),
        ("TIMED_SOCIAL", "Timed Social Media Access Windows", "Timed Social Media Sessions", 1.8, 6.2 + (2.2 if distracting_min >= 15 else 0.0), 3.0 if strictness >= 3 else 1.4, "F" in act_set),
        ("POMODORO", "Pomodoro / Deep Work Cadence", "Pomodoro", 1.6, 8.2, 1.1, "D" in act_set or strictness == 2),
        ("TASK_PRIORITY", "A* Task Prioritization Alignment", "Task Prioritization", 1.2, 9.8 + (2.5 if overdue else 0.0), 0.7, "C" in act_set),
        ("SCHED_RESTRUCTURE", "A* Schedule Restructuring", "Schedule Restructuring", 2.0, 8.8 + (3.0 if overloaded else 0.0), 1.3, "G" in act_set or overloaded),
        ("BREAK_MGMT", "Restorative Break & Sleep Guard", "Break Management", 1.1, 7.6 + (4.5 if is_late_night else 0.0), 0.9, "I" in act_set or is_late_night),
        ("DEADLINE_RECOVERY", "Deadline Recovery Escalation", "Deadline Recovery", 1.4, 9.4 + (3.2 if overdue else 0.0), 1.0, "H" in act_set or overdue),
        ("ACCOUNTABILITY", "Contextual Accountability Reminders", "Accountability Reminders", 0.9, 6.9, 1.5, "A" in act_set or "B" in act_set),
        ("DAILY_GOAL_RECOVERY", "Daily Goal Recovery Allocation", "Daily Goal Recovery", 1.5, 7.8 + (2.4 if goal_deficit else 0.0), 1.1, "J" in act_set or (goal_deficit and "Deep Focus" in chosen_branch)),
    ]

    breakdown = []
    for code, sname, cat, cost, ben, risk, is_sel in specs:
        net = round(ben - cost - risk * 0.5, 2)
        breakdown.append({
            "code": code,
            "strategyName": sname,
            "category": cat,
            "cost": round(cost, 2),
            "benefit": round(ben, 2),
            "risk": round(risk, 2),
            "netValue": net,
            "selected": bool(is_sel),
        })
    return breakdown


def run_aostar(ctx: Dict[str, Any]) -> Dict[str, Any]:
    t0 = time.perf_counter()
    strictness = max(1, min(4, int(ctx.get("strictnessLevel", 2))))
    profile = STRICTNESS_PROFILES[strictness]

    (
        nodes,
        feedback_notes,
        detected_problems,
        problem_summary,
        pending_tasks,
        completed_tasks,
        cycle_ids,
    ) = build_and_or_graph(ctx)

    has_task_list = isinstance(ctx.get("tasks"), list)
    pending_count = len(pending_tasks) if has_task_list else int(ctx.get("pendingTaskCount", 0))
    no_pending_work = (pending_count == 0)
    remaining_work_min = (
        sum(t["remainingMinutes"] for t in pending_tasks)
        if has_task_list
        else int(ctx.get("remainingWorkMin", 60))
    )
    available_time_min = int(ctx.get("availableTimeMin", 180))

    parents: Dict[str, List[str]] = {nid: [] for nid in nodes}
    for nid, node in nodes.items():
        for _, _, _, children in node.connectors:
            for ch in children:
                if nid not in parents[ch]:
                    parents[ch].append(nid)

    def evaluate_connector(conn: Tuple[str, str, float, List[str]]) -> float:
        _, _, arc_cost, children = conn
        if any(nodes[c].impossible for c in children):
            return 999.0 + arc_cost
        return arc_cost + sum(nodes[c].cost for c in children)

    def trace_unexpanded(nid: str, visited: Set[str]) -> Optional[str]:
        if nid in visited:
            return None
        visited.add(nid)
        node = nodes[nid]
        if node.solved or node.impossible:
            return None
        if not node.expanded:
            return nid
        if node.best_connector:
            for ch in node.best_connector[3]:
                res = trace_unexpanded(ch, visited)
                if res is not None:
                    return res
        return None

    def update_ancestors(start_id: str) -> None:
        queue = [start_id]
        enqueued: Set[str] = {start_id}
        passes = 0
        while queue and passes < 300:
            passes += 1
            curr = queue.pop(0)
            enqueued.discard(curr)
            node = nodes[curr]
            if node.node_type == "LEAF":
                node.solved = not node.impossible
                for p in parents.get(curr, []):
                    if nodes[p].expanded and p not in enqueued:
                        queue.append(p)
                        enqueued.add(p)
                continue

            if not node.connectors:
                continue

            old_cost = node.cost
            old_solved = node.solved
            old_conn = node.best_connector[0] if node.best_connector else None

            if node.impossible:
                node.solved = False
                node.cost = 999.0
            elif node.node_type in ("OR", "ROOT"):
                feasible_conns = [c for c in node.connectors if not all(nodes[ch].impossible for ch in c[3])]
                pool = feasible_conns if feasible_conns else node.connectors
                best_conn = min(pool, key=evaluate_connector)
                node.best_connector = best_conn
                node.cost = round(evaluate_connector(best_conn), 3)
                node.solved = (not node.impossible) and all(nodes[c].solved for c in best_conn[3])
            elif node.node_type == "AND":
                conn = node.connectors[0]
                node.best_connector = conn
                if any(nodes[c].impossible for c in conn[3]):
                    node.impossible = True
                    node.impossible_reason = "Required AND child node is unsolvable/impossible."
                    node.cost = 999.0
                    node.solved = False
                else:
                    node.cost = round(evaluate_connector(conn), 3)
                    node.solved = all(nodes[c].solved for c in conn[3])

            new_conn = node.best_connector[0] if node.best_connector else None
            if (
                curr == start_id
                or abs(node.cost - old_cost) > 1e-6
                or node.solved != old_solved
                or new_conn != old_conn
            ):
                for p in parents.get(curr, []):
                    if nodes[p].expanded and p not in enqueued:
                        queue.append(p)
                        enqueued.add(p)

    iterations = 0
    expanded_sequence: List[str] = []
    while not nodes["ROOT"].solved and iterations < 120:
        iterations += 1
        target = trace_unexpanded("ROOT", set())
        if target is None:
            break
        tnode = nodes[target]
        tnode.expanded = True
        expanded_sequence.append(target)
        update_ancestors(target)

    # Bottom-up benefit propagation (genuine aggregation instead of placeholder sums)
    memo_benefit: Dict[str, float] = {}

    def compute_node_benefit(nid: str, seen: Set[str]) -> float:
        if nid in memo_benefit:
            return memo_benefit[nid]
        if nid in seen:
            return 0.0
        seen.add(nid)
        n = nodes[nid]
        if n.node_type == "LEAF":
            memo_benefit[nid] = n.benefit
            return n.benefit
        if n.impossible:
            memo_benefit[nid] = 0.0
            return 0.0
        if n.best_connector:
            b = sum(compute_node_benefit(ch, seen) for ch in n.best_connector[3])
        elif n.connectors:
            b = sum(compute_node_benefit(ch, seen) for ch in n.connectors[0][3])
        else:
            b = n.benefit
        memo_benefit[nid] = round(b, 2)
        n.benefit = memo_benefit[nid]
        return memo_benefit[nid]

    for nid in nodes:
        compute_node_benefit(nid, set())

    # Determine optimal selected path nodes & edges
    selected_node_ids: Set[str] = set()
    selected_edge_keys: Set[Tuple[str, str]] = set()
    action_codes: List[str] = []

    def mark_selected(nid: str) -> None:
        if nid in selected_node_ids:
            return
        selected_node_ids.add(nid)
        node = nodes[nid]
        if node.action_code:
            action_codes.append(node.action_code)
        if node.best_connector:
            _, _, _, children = node.best_connector
            for ch in children:
                selected_edge_keys.add((nid, ch))
                mark_selected(ch)

    mark_selected("ROOT")

    # Pruning pass: explicitly mark suboptimal OR branches and impossible strategies as pruned
    chosen_branch = nodes["ROOT"].best_connector[1] if nodes["ROOT"].best_connector else "Moderate Strategy"
    root_best_cost = round(nodes["ROOT"].cost, 2)

    for nid, node in nodes.items():
        if node.impossible:
            node.pruned = True
            if not node.prune_reason:
                node.prune_reason = node.impossible_reason or "Marked infeasible under active constraints"
        elif nid not in selected_node_ids:
            if nid.startswith("STRAT_"):
                node.pruned = True
                node.prune_reason = f"Pruned: cost {round(node.cost, 2)} exceeds selected '{chosen_branch}' (cost {root_best_cost})"
            elif any((p in selected_node_ids and nodes[p].node_type in ("OR", "ROOT")) for p in parents.get(nid, [])):
                node.pruned = True
                node.prune_reason = f"Pruned at OR choice point in favor of lower-cost alternative"

    unique_actions: List[str] = []
    for a in action_codes:
        if a not in unique_actions:
            unique_actions.append(a)

    # Full graph serialization with complete inspection fields
    graph_nodes: List[Dict[str, Any]] = []
    graph_edges: List[Dict[str, Any]] = []
    for nid, node in nodes.items():
        is_sel = nid in selected_node_ids
        children_ids = list(dict.fromkeys(ch for _, _, _, chs in node.connectors for ch in chs))
        parent_ids = parents.get(nid, [])
        selected_parent = next((p for p in parent_ids if p in selected_node_ids), parent_ids[0] if parent_ids else None)

        if node.impossible:
            sel_status = "IMPOSSIBLE"
            node_expl = node.impossible_reason or "Branch violates active constraints or contains dependency cycle."
        elif is_sel:
            sel_status = "SELECTED_OPTIMAL"
            if node.node_type == "ROOT":
                node_expl = f"Selected '{chosen_branch}' minimizing total AND-OR cost ({root_best_cost}) under {profile['label']}."
            elif node.node_type == "AND":
                node_expl = f"Required AND composition on optimal path; total cost {round(node.cost, 2)} across {len(children_ids)} child node(s)."
            elif node.node_type == "OR":
                chosen_child = node.best_connector[3][0] if node.best_connector else "none"
                node_expl = f"OR choice selected '{chosen_child}' as lowest-cost viable branch (cost {round(node.cost, 2)})."
            else:
                node_expl = f"Leaf included in optimal execution plan: {node.status_note}."
        elif node.pruned:
            sel_status = "PRUNED"
            node_expl = node.prune_reason or "Pruned because an alternative branch achieved lower cost."
        elif node.expanded:
            sel_status = "EXPLORED_ALTERNATIVE"
            node_expl = f"Evaluated during AO* search (cost {round(node.cost, 2)}), not chosen on optimal path."
        else:
            sel_status = "UNEXPLORED"
            node_expl = f"Not expanded because upper-level OR branch selected a lower-cost path first (heuristic h={round(node.h, 2)})."

        graph_nodes.append({
            "id": node.node_id,
            "label": node.label,
            "type": node.node_type,
            "tier": node.tier,
            "cost": round(node.cost, 2),
            "heuristic": round(node.h, 2),
            "benefit": round(node.benefit, 2),
            "selected": is_sel,
            "expanded": bool(node.expanded),
            "solved": bool(node.solved),
            "pruned": bool(node.pruned),
            "pruneReason": node.prune_reason,
            "impossible": bool(node.impossible),
            "parentId": selected_parent,
            "parentIds": parent_ids,
            "childrenCount": len(children_ids),
            "selectionStatus": sel_status,
            "explanation": node_expl,
            "actionCode": node.action_code,
            "taskId": node.task_id,
            "taskMeta": node.task_meta,
            "statusNote": node.status_note or ("Included in optimal path" if is_sel else "Alternative branch"),
        })

        for _, clabel, arc_cost, children in node.connectors:
            conn_type = "OR" if node.node_type in ("ROOT", "OR") else "AND"
            for ch in children:
                edge_sel = (nid, ch) in selected_edge_keys
                graph_edges.append({
                    "from": nid,
                    "to": ch,
                    "connector": f"{conn_type}: {clabel}" if conn_type == "OR" and nid == "ROOT" else conn_type,
                    "arcCost": round(arc_cost, 2),
                    "selected": edge_sel,
                    "pruned": bool(nodes[ch].pruned or nodes[nid].pruned),
                })

    root_alternatives = [
        {
            "branchId": conn[0],
            "strategyName": conn[1],
            "targetNode": conn[3][0],
            "totalCost": round(evaluate_connector(conn), 2),
            "netUtility": round(max(0.0, 32.0 - evaluate_connector(conn)), 2) if not nodes[conn[3][0]].impossible else 0.0,
            "selected": nodes["ROOT"].best_connector is not None and nodes["ROOT"].best_connector[0] == conn[0],
            "feasible": not nodes[conn[3][0]].impossible,
            "reason": (
                nodes[conn[3][0]].impossible_reason
                if nodes[conn[3][0]].impossible
                else (
                    f"Optimal minimum-cost AND-OR path for {profile['label']} & active tasks"
                    if (nodes["ROOT"].best_connector is not None and nodes["ROOT"].best_connector[0] == conn[0])
                    else f"Higher hyper-arc cost ({round(evaluate_connector(conn), 2)}) relative to active constraints"
                )
            ),
        }
        for conn in nodes["ROOT"].connectors
    ]

    total_cost = round(nodes["ROOT"].cost, 2)
    insufficient_benefit = no_pending_work and has_task_list
    if insufficient_benefit:
        expected_benefit: Optional[float] = None
        net_utility = 0.0
    else:
        expected_benefit = round(sum(ACTION_CATALOG[c]["baseBenefit"] for c in unique_actions), 2)
        base_cost_sum = round(sum(ACTION_CATALOG[c]["baseCost"] for c in unique_actions), 2)
        net_utility = round(expected_benefit - base_cost_sum, 2)

    # D. Step-by-Step Action Plan linked directly to real tasks
    astar_summary = ctx.get("astarSummary") or {}
    top_pending = pending_tasks[0] if pending_tasks else None
    top_task_title = (
        top_pending["title"]
        if top_pending
        else (astar_summary.get("recommendedTaskTitle") or "your highest-priority pending task")
    )
    step_by_step_plan: List[Dict[str, Any]] = []
    if no_pending_work and has_task_list:
        step_by_step_plan.append({
            "step": 1,
            "title": "Review Completed Progress" if completed_tasks else "Add Tasks to Activate Strategy Plan",
            "category": "Task Alignment",
            "trigger": "Task Manager state check",
            "durationOrRule": f"{len(completed_tasks)} task(s) finished today" if completed_tasks else "0 pending tasks",
            "expectedBenefit": "All pending work is clear; optional preventative focus remains ready.",
        })
    else:
        for idx, code in enumerate(unique_actions, start=1):
            meta = ACTION_CATALOG[code]
            dur_rule = "Immediate trigger"
            if code == "D":
                est_block = (
                    f"{min(90, max(25, top_pending['remainingMinutes']))}m"
                    if top_pending and top_pending["remainingMinutes"] > 0
                    else "25–60m"
                )
                dur_rule = f"{est_block} uninterrupted focus sprint on '{top_task_title}'"
            elif code == "E":
                dur_rule = "Block distracting apps/domains during focus window"
            elif code == "F":
                dur_rule = "5–10m bounded social access timer"
            elif code == "C":
                rem_label = f" ({top_pending['remainingMinutes']}m left)" if top_pending else ""
                dur_rule = f"Start [{top_pending['priority'] if top_pending else 'TOP'}]: {top_task_title}{rem_label}"
            elif code == "G":
                dur_rule = "Adopt revised time slots before sleep"
            elif code == "H":
                overdue_n = sum(1 for t in pending_tasks if t["isOverdue"])
                dur_rule = (
                    f"Immediate triage for {overdue_n} overdue / deadline-critical task(s)"
                    if overdue_n > 0
                    else "Escalate nearest deadline task"
                )
            step_by_step_plan.append({
                "step": idx,
                "title": meta["name"],
                "category": meta["category"],
                "trigger": f"Action [{code}] under {chosen_branch}",
                "durationOrRule": dur_rule,
                "expectedBenefit": meta["description"],
            })

    # E. Time-Saving Recommendations
    website_summary = ctx.get("websiteSummary") or {}
    time_saving_recs: List[Dict[str, Any]] = []
    for lim in (website_summary.get("exceededLimits") or []):
        used_m = int(lim.get("usedMin", 0))
        cap_m = int(lim.get("limitMin", 15))
        time_saving_recs.append({
            "domainOrSource": str(lim.get("domain", "Distracting Site")),
            "currentMin": used_m,
            "recommendedCapMin": cap_m,
            "estimatedSavedMin": max(10, used_m - cap_m + 15),
            "action": f"Enforce strict limit ({cap_m}m/day cap reached) and redirect back to {top_task_title}.",
        })
    dist_min = int(website_summary.get("distractingMin", 0))
    top_dist = website_summary.get("topDistractingDomain")
    if dist_min > 15 and not time_saving_recs:
        cap_rec = max(10, round(dist_min * 0.4))
        time_saving_recs.append({
            "domainOrSource": str(top_dist or "Social & Entertainment Sites"),
            "currentMin": dist_min,
            "recommendedCapMin": cap_rec,
            "estimatedSavedMin": max(10, dist_min - cap_rec),
            "action": f"Trim distracting browsing from {dist_min}m to {cap_rec}m via timed break sessions.",
        })
    if not no_pending_work and remaining_work_min > available_time_min:
        overage = remaining_work_min - available_time_min
        time_saving_recs.append({
            "domainOrSource": "Optional Task Backlog",
            "currentMin": overage,
            "recommendedCapMin": 0,
            "estimatedSavedMin": min(overage, 90),
            "action": "Postpone optional items via A* overload revision to protect tonight's sleep target.",
        })

    # F. 10-Category Strategy Breakdown
    strategy_breakdown = build_10_strategy_breakdown(ctx, unique_actions, chosen_branch)

    # G. Execution Priority Order (tasks + top actions)
    critical_n = sum(1 for t in pending_tasks if t["priority"] == "CRITICAL") if has_task_list else int(ctx.get("criticalPending", 0))
    overdue_n = sum(1 for t in pending_tasks if t["isOverdue"]) if has_task_list else int(ctx.get("overdueCount", 0))
    exec_priority: List[Dict[str, Any]] = []
    if pending_tasks:
        for rank_i, t in enumerate(pending_tasks[:6], start=1):
            base_u = PRIORITY_PENALTY_WEIGHT.get(t["priority"], 1.2) * 3.0 + (4.0 if t["isOverdue"] else 0.0)
            dl_tag = "OVERDUE" if t["isOverdue"] else (f"{t['minutesUntilDeadline']}m left" if t["minutesUntilDeadline"] is not None else "No deadline")
            exec_priority.append({
                "rank": rank_i,
                "actionCode": f"T{rank_i}",
                "title": f"{t['title']} ({t['remainingMinutes']}m · {dl_tag})",
                "priority": "CRITICAL" if t["isOverdue"] or t["priority"] == "CRITICAL" else t["priority"],
                "urgencyScore": round(base_u, 1),
            })
    else:
        ranked_codes = sorted(
            unique_actions,
            key=lambda c: -(
                ACTION_CATALOG[c]["baseBenefit"]
                + (4.0 if c in ("H", "C") and (critical_n > 0 or overdue_n > 0) else 0.0)
                + (3.0 if c == "E" and (len(website_summary.get("exceededLimits") or []) > 0 or strictness >= 3) else 0.0)
            ),
        )
        for rank_i, code in enumerate(ranked_codes, start=1):
            meta = ACTION_CATALOG[code]
            u_score = round(meta["baseBenefit"] - meta["baseCost"] + (3.0 if code in ("H", "C", "E", "D") else 0.0), 1)
            prio = (
                "CRITICAL"
                if rank_i == 1 and (critical_n > 0 or overdue_n > 0 or len(website_summary.get("exceededLimits") or []) > 0)
                else ("HIGH" if rank_i <= 2 else ("MEDIUM" if rank_i <= 4 else "LOW"))
            )
            exec_priority.append({
                "rank": rank_i,
                "actionCode": code,
                "title": meta["name"],
                "priority": prio,
                "urgencyScore": u_score,
            })

    exec_ms = round((time.perf_counter() - t0) * 1000, 2)
    nodes_expanded_count = sum(1 for n in nodes.values() if n.expanded)

    if insufficient_benefit:
        explanation = (
            f"AO* evaluated {len(nodes)} AND-OR nodes across {len(root_alternatives)} strategy branches at {profile['label']} "
            f"in {iterations} pass(es) ({exec_ms}ms). "
            + (
                f"All {len(completed_tasks)} scheduled task(s) are completed; no pending tasks require escalation."
                if completed_tasks
                else "No tasks found in Task Manager; add tasks to compute task-driven intervention utility."
            )
        )
    else:
        explanation = (
            f"AO* evaluated {len(nodes)} AND-OR graph nodes ({nodes_expanded_count} expanded) across {len(root_alternatives)} strategy branches "
            f"under {profile['label']} in {iterations} pass(es) ({exec_ms}ms) and selected '{chosen_branch}' "
            f"(total cost={total_cost}, expected benefit={expected_benefit}, net utility=+{net_utility}) "
            f"targeting {pending_count} pending task(s) with actions [{', '.join(unique_actions)}]."
        )

    total_logged_min = int(ctx.get("dailyProductiveMin", 0))

    return {
        "algorithm": "AO*",
        "strictnessLevel": strictness,
        "strictnessLabel": profile["label"],
        "rootNode": "ROOT",
        "detectedProblems": detected_problems,
        "problemSeveritySummary": problem_summary,
        "chosenStrategy": chosen_branch,
        "selectedActions": unique_actions,
        "actionDetails": [
            {
                "code": c,
                "name": ACTION_CATALOG[c]["name"],
                "category": ACTION_CATALOG[c]["category"],
                "description": ACTION_CATALOG[c]["description"],
                "baseCost": ACTION_CATALOG[c]["baseCost"],
                "baseBenefit": ACTION_CATALOG[c]["baseBenefit"],
                "netGain": round(ACTION_CATALOG[c]["baseBenefit"] - ACTION_CATALOG[c]["baseCost"], 2),
            }
            for c in unique_actions
        ],
        "stepByStepActionPlan": step_by_step_plan,
        "timeSavingRecommendations": time_saving_recs,
        "strategyBreakdown": strategy_breakdown,
        "executionPriorityOrder": exec_priority,
        "solutionGraph": {
            "nodes": graph_nodes,
            "edges": graph_edges,
        },
        "alternatives": root_alternatives,
        "totalCost": total_cost,
        "expectedBenefit": expected_benefit,
        "insufficientBenefitData": insufficient_benefit,
        "netUtility": net_utility,
        "nodesEvaluated": nodes_expanded_count,
        "totalNodes": len(nodes),
        "iterations": iterations,
        "executionTimeMs": exec_ms,
        "solved": nodes["ROOT"].solved,
        "totalLoggedMin": total_logged_min,
        "totalRemainingMin": remaining_work_min,
        "taskSummary": {
            "pendingCount": pending_count,
            "completedCount": len(completed_tasks),
            "overdueCount": overdue_n,
            "criticalCount": critical_n,
            "cycleCount": len(cycle_ids),
        },
        "feedbackApplied": feedback_notes,
        "explanation": explanation,
    }


if __name__ == "__main__":
    raw_input = sys.stdin.read()
    data = json.loads(raw_input) if raw_input.strip() else {}
    result = run_aostar(data)
    print(json.dumps(result))
