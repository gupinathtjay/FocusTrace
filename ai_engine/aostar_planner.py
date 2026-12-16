#!/usr/bin/env python3
"""
FocusTrace AO* Search Intervention & Productivity Strategy Optimizer.

Implements genuine AO* Search over an explicit AND-OR graph of intervention
actions (A-J) and multi-strategy hyper-arcs, evaluating tasks, deadlines,
A* schedule feasibility, website usage & limit violations, daily goal deficits,
and historical intervention effectiveness to emit all 13 structured planning outputs.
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
        "description": "Pin the top-ranked A* task with deadline slack and estimated completion block.",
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
    ):
        self.node_id = node_id
        self.label = label
        self.node_type = node_type  # ROOT | OR | AND | LEAF
        self.h = heuristic_cost
        self.cost = heuristic_cost
        self.benefit = benefit
        self.status_note = status_note
        self.action_code = action_code
        self.solved = node_type == "LEAF"
        self.expanded = node_type == "LEAF"
        # connectors: list of (connector_id, connector_label, arc_cost, [child_node_ids])
        self.connectors: List[Tuple[str, str, float, List[str]]] = []
        self.best_connector: Optional[Tuple[str, str, float, List[str]]] = None


def detect_problems(ctx: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], str]:
    pending = int(ctx.get("pendingTaskCount", 0))
    mandatory_pending = int(ctx.get("mandatoryPending", pending))
    critical_pending = int(ctx.get("criticalPending", 0))
    overdue = int(ctx.get("overdueCount", 0))
    closest_dl = ctx.get("closestDeadlineMin")
    distraction_freq = int(ctx.get("distractionFrequency", 0))
    remaining_work = int(ctx.get("remainingWorkMin", 0))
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

    problems: List[Dict[str, Any]] = []

    if critical_pending > 0 or overdue > 0 or (closest_dl is not None and int(closest_dl) <= 180):
        sev = "CRITICAL" if (overdue > 0 or critical_pending > 0) else "HIGH"
        problems.append({
            "code": "DEADLINE_PRESSURE",
            "title": "Critical / Overdue Task Pressure",
            "severity": sev,
            "metricSummary": f"{critical_pending} critical, {overdue} overdue, closest deadline {closest_dl if closest_dl is not None else 'N/A'}m",
            "impact": "High risk of missing mandatory milestones without immediate single-task lock-in.",
        })

    astar_deferred = int(astar_summary.get("deferredCount", 0))
    if remaining_work > max(30, avail_min) or (astar_summary and astar_summary.get("feasible") is False):
        problems.append({
            "code": "CAPACITY_OVERLOAD",
            "title": "Schedule Capacity Overload",
            "severity": "HIGH" if remaining_work > avail_min + 60 else "MEDIUM",
            "metricSummary": f"{remaining_work}m workload vs {avail_min}m available ({astar_deferred} deferred in A*)",
            "impact": "Unprioritized work will spill past sleep target unless optional items are deferred.",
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

    if daily_goal_target > 0 and daily_productive_min < daily_goal_target * 0.5 and pending > 0:
        problems.append({
            "code": "DAILY_GOAL_DEFICIT",
            "title": "Daily Productive Goal Deficit",
            "severity": "MEDIUM",
            "metricSummary": f"{daily_productive_min}m logged vs {daily_goal_target}m daily target",
            "impact": "Additional focused blocks required today to stay aligned with career study/work goal.",
        })

    if is_late_night:
        problems.append({
            "code": "LATE_NIGHT_EXHAUSTION",
            "title": "Late-Night Fatigue & Sleep Window Risk",
            "severity": "HIGH",
            "metricSummary": f"Active between 00:00–05:00 with {mandatory_pending} mandatory task(s) left",
            "impact": "Continuing unstructured screen use harms tomorrow's Wake-up Discipline and retention.",
        })

    if acceptance_rate < 0.45 and distraction_freq >= 2:
        problems.append({
            "code": "LOW_FOCUS_ADHERENCE",
            "title": "Low Historical Intervention Follow-Through",
            "severity": "MEDIUM",
            "metricSummary": f"{round(acceptance_rate * 100)}% positive response rate across recent triggers",
            "impact": "Soft reminders alone are frequently dismissed; stricter guardrails improve return-to-focus.",
        })

    if not problems:
        summary = "No severe bottlenecks detected — maintaining structured preventative focus reinforcement."
    else:
        crit_n = sum(1 for p in problems if p["severity"] == "CRITICAL")
        high_n = sum(1 for p in problems if p["severity"] == "HIGH")
        summary = f"Detected {len(problems)} bottleneck(s): {crit_n} critical, {high_n} high-priority constraints."

    return problems, summary


def build_and_or_graph(ctx: Dict[str, Any]) -> Tuple[Dict[str, AOStarNode], List[str], List[Dict[str, Any]], str]:
    strictness = int(ctx.get("strictnessLevel", 2))
    pending_count = int(ctx.get("pendingTaskCount", 0))
    mandatory_pending = int(ctx.get("mandatoryPending", pending_count))
    critical_pending = int(ctx.get("criticalPending", 0))
    overdue_count = int(ctx.get("overdueCount", 0))
    closest_deadline_min = ctx.get("closestDeadlineMin")
    distraction_freq = int(ctx.get("distractionFrequency", 1))
    remaining_work_min = int(ctx.get("remainingWorkMin", 60))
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

    problems, problem_summary = detect_problems(ctx)
    urgent_deadline = (
        critical_pending > 0
        or overdue_count > 0
        or (closest_deadline_min is not None and int(closest_deadline_min) <= 180)
    )
    overloaded = remaining_work_min > max(30, available_time_min)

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
            val += 3.8 if (mandatory_pending > 0 or critical_pending > 0) else 0.5
            note = "Links top A* priority task directly"
        elif code == "D":
            val += 3.8 if (mandatory_pending > 0 or critical_pending > 0) else 0.6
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
                friction += 14.0
            elif strictness == 2:
                friction += 6.5 if (distraction_freq < 3 and distracting_web_min < 30 and len(exceeded_limits) == 0) else 2.2
            elif strictness == 3:
                val += 3.5 + min(4.0, distraction_freq * 0.8)
            else:
                val += 6.0 + min(5.0, distraction_freq * 1.0)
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
            val += 2.4 if strictness <= 2 else 0.8
            note = "Timed access gate with follow-up reminder"
        elif code == "G":
            val += 5.8 if overloaded else 1.2
            note = "Restructures A* free slots before sleep"
        elif code == "H":
            val += 6.4 if urgent_deadline else 0.4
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
        return cost, round(val, 2), note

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
        )

    # Subgoal AND/OR nodes
    nodes["AND_DE"] = AOStarNode(
        "AND_DE",
        "Focus Mode + Strict Distraction Blocking",
        "AND",
        12.0,
        benefit=nodes["D"].benefit + nodes["E"].benefit,
        status_note="Combines Focus Session (D) and Blocking (E)",
    )
    nodes["AND_DE"].connectors = [("C_DE", "AND", 0.5, ["D", "E"])]

    block_arc_cost = 0.6 if (strictness >= 3 or len(exceeded_limits) > 0) else 3.2
    if blocking_samples >= min_sample and blocking_override_rate is not None and blocking_override_rate > 0.6 and strictness == 3:
        block_arc_cost += 1.5

    nodes["OR_FOCUS"] = AOStarNode(
        "OR_FOCUS",
        "Focus Enforcement & Access Control",
        "OR",
        6.0,
        status_note="Selects Focus Session (D), Blocking (E), or Both",
    )
    nodes["OR_FOCUS"].connectors = [
        ("OPT_SESSION", "OR", 0.4, ["D"]),
        ("OPT_BLOCK", "OR", block_arc_cost, ["E"]),
        ("OPT_BOTH", "OR", 0.3 if (strictness >= 3 or len(exceeded_limits) > 0) else 4.0, ["AND_DE"]),
    ]

    nodes["AND_HGJ"] = AOStarNode(
        "AND_HGJ",
        "Deadline Recovery + Schedule Restructuring + Daily Goal Recovery",
        "AND",
        14.0,
        benefit=nodes["H"].benefit + nodes["G"].benefit + nodes["J"].benefit,
        status_note="Full overload & deadline recovery bundle",
    )
    nodes["AND_HGJ"].connectors = [("C_HGJ", "AND", 0.5, ["H", "G", "J"])]

    nodes["OR_TRIAGE"] = AOStarNode(
        "OR_TRIAGE",
        "Deadline & Schedule Recovery Triage",
        "OR",
        7.0,
        status_note="Evaluates Deadline Recovery (H) vs Rescheduling (G) vs Combined",
    )
    nodes["OR_TRIAGE"].connectors = [
        ("OPT_DEADLINE", "OR", 0.6 if urgent_deadline else 3.5, ["H"]),
        ("OPT_REVISE", "OR", 0.6 if overloaded else 3.5, ["G"]),
        ("OPT_OVERLOAD", "OR", 0.2 if (overloaded and urgent_deadline) else 3.0, ["AND_HGJ"]),
    ]

    # Top-level composite strategies under ROOT
    nodes["STRAT_GENTLE"] = AOStarNode(
        "STRAT_GENTLE",
        "Gentle Awareness & Timed Access Strategy",
        "AND",
        14.0,
        status_note="Non-intrusive reminders + optional timed social window",
    )
    nodes["STRAT_GENTLE"].connectors = [
        ("CONN_GENTLE", "AND", (0.5 if strictness == 1 else 6.0) + strategy_bonus_cost("Gentle Strategy"), ["A", "B", "F"])
    ]

    nodes["STRAT_MODERATE"] = AOStarNode(
        "STRAT_MODERATE",
        "Moderate Guided Focus & Pomodoro Strategy",
        "AND",
        14.0,
        status_note="Prioritized task + guided focus timer",
    )
    nodes["STRAT_MODERATE"].connectors = [
        ("CONN_MODERATE", "AND", (0.5 if strictness == 2 else 2.8) + strategy_bonus_cost("Moderate Strategy"), ["A", "B", "C", "OR_FOCUS"])
    ]

    nodes["STRAT_STRICT"] = AOStarNode(
        "STRAT_STRICT",
        "Strict Priority, Blocking & Deadline Recovery",
        "AND",
        15.0,
        status_note="Blocks distractions when urgent deadlines or limits trigger",
    )
    nodes["STRAT_STRICT"].connectors = [
        ("CONN_STRICT", "AND", (0.4 if (strictness >= 3 or urgent_deadline or len(exceeded_limits) > 0) else 4.5) + strategy_bonus_cost("Strict Strategy"), ["A", "C", "OR_FOCUS", "OR_TRIAGE"])
    ]

    nodes["STRAT_DEEP_FOCUS"] = AOStarNode(
        "STRAT_DEEP_FOCUS",
        "Deep Focus Lock-In & Overload Protection",
        "AND",
        16.0,
        status_note="Enforces session + blocking + full deadline/backlog triage",
    )
    nodes["STRAT_DEEP_FOCUS"].connectors = [
        ("CONN_DEEP", "AND", (0.2 if strictness == 4 else 5.5) + strategy_bonus_cost("Deep Focus Strategy"), ["C", "AND_DE", "OR_TRIAGE"])
    ]

    nodes["STRAT_LATE_NIGHT"] = AOStarNode(
        "STRAT_LATE_NIGHT",
        "Late-Night Break & Sleep Recovery Strategy",
        "AND",
        12.0,
        status_note="Protects sleep window when active past midnight",
    )
    nodes["STRAT_LATE_NIGHT"].connectors = [
        ("CONN_LATE", "AND", (0.2 if is_late_night else 25.0) + strategy_bonus_cost("Late-Night Sleep Guard"), ["A", "I", "G", "J"])
    ]

    dedup_notes = list(dict.fromkeys(feedback_notes))
    if any(int((strategy_stats.get(k) or {}).get("sampleSize", 0)) >= min_sample for k in strategy_stats):
        dedup_notes.append(f"Applied confidence-weighted historical strategy weights (min sample n={min_sample})")

    nodes["ROOT"] = AOStarNode(
        "ROOT",
        "Optimal Productivity & Intervention Plan",
        "ROOT",
        10.0,
        status_note="OR-selection across 5 composite execution branches",
    )
    nodes["ROOT"].connectors = [
        ("BRANCH_GENTLE", "Gentle Strategy", 0.0, ["STRAT_GENTLE"]),
        ("BRANCH_MODERATE", "Moderate Strategy", 0.0, ["STRAT_MODERATE"]),
        ("BRANCH_STRICT", "Strict Strategy", 0.0, ["STRAT_STRICT"]),
        ("BRANCH_DEEP", "Deep Focus Strategy", 0.0, ["STRAT_DEEP_FOCUS"]),
        ("BRANCH_LATE_NIGHT", "Late-Night Sleep Guard", 0.0, ["STRAT_LATE_NIGHT"]),
    ]

    return nodes, dedup_notes, problems, problem_summary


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
    nodes, feedback_notes, detected_problems, problem_summary = build_and_or_graph(ctx)
    parents: Dict[str, Set[str]] = {nid: set() for nid in nodes}
    for nid, node in nodes.items():
        for _, _, _, children in node.connectors:
            for ch in children:
                parents[ch].add(nid)

    def evaluate_connector(conn: Tuple[str, str, float, List[str]]) -> float:
        _, _, arc_cost, children = conn
        return arc_cost + sum(nodes[c].cost for c in children)

    def trace_unexpanded(nid: str, visited: Set[str]) -> Optional[str]:
        if nid in visited:
            return None
        visited.add(nid)
        node = nodes[nid]
        if node.solved:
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
        while queue and passes < 200:
            passes += 1
            curr = queue.pop(0)
            enqueued.discard(curr)
            node = nodes[curr]
            if node.node_type == "LEAF":
                node.solved = True
                for p in parents.get(curr, set()):
                    if nodes[p].expanded and p not in enqueued:
                        queue.append(p)
                        enqueued.add(p)
                continue

            if not node.connectors:
                continue

            old_cost = node.cost
            old_solved = node.solved
            old_conn = node.best_connector[0] if node.best_connector else None

            if node.node_type in ("OR", "ROOT"):
                best_conn = min(node.connectors, key=evaluate_connector)
                node.best_connector = best_conn
                node.cost = round(evaluate_connector(best_conn), 3)
                node.solved = all(nodes[c].solved for c in best_conn[3])
            elif node.node_type == "AND":
                conn = node.connectors[0]
                node.best_connector = conn
                node.cost = round(evaluate_connector(conn), 3)
                node.solved = all(nodes[c].solved for c in conn[3])

            new_conn = node.best_connector[0] if node.best_connector else None
            if (
                curr == start_id
                or abs(node.cost - old_cost) > 1e-6
                or node.solved != old_solved
                or new_conn != old_conn
            ):
                for p in parents.get(curr, set()):
                    if nodes[p].expanded and p not in enqueued:
                        queue.append(p)
                        enqueued.add(p)

    iterations = 0
    while not nodes["ROOT"].solved and iterations < 100:
        iterations += 1
        target = trace_unexpanded("ROOT", set())
        if target is None:
            break
        tnode = nodes[target]
        tnode.expanded = True
        update_ancestors(target)

    # Determine selected path nodes & edges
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

    # Deduplicate action codes preserving order
    unique_actions: List[str] = []
    for a in action_codes:
        if a not in unique_actions:
            unique_actions.append(a)

    # Full graph serialization (both selected optimal nodes AND explored alternatives for interactive inspection)
    graph_nodes: List[Dict[str, Any]] = []
    graph_edges: List[Dict[str, Any]] = []
    for nid, node in nodes.items():
        # Include ROOT, top strategy nodes, intermediate subgoals, and leaves
        is_sel = nid in selected_node_ids
        graph_nodes.append({
            "id": node.node_id,
            "label": node.label,
            "type": node.node_type,
            "cost": round(node.cost, 2),
            "benefit": round(node.benefit if node.action_code else sum(nodes[ch].cost * 0 + (ACTION_CATALOG[nodes[ch].action_code]["baseBenefit"] if nodes[ch].action_code else 6.0) for _, _, _, chs in node.connectors for ch in chs[:1]), 2),
            "selected": is_sel,
            "actionCode": node.action_code,
            "statusNote": node.status_note or ("Included in optimal path" if is_sel else "Alternative branch"),
        })
        for _, clabel, arc_cost, children in node.connectors:
            conn_type = "OR" if node.node_type in ("ROOT", "OR") else "AND"
            for ch in children:
                graph_edges.append({
                    "from": nid,
                    "to": ch,
                    "connector": f"{conn_type}: {clabel}" if conn_type == "OR" and nid == "ROOT" else conn_type,
                    "arcCost": round(arc_cost, 2),
                    "selected": (nid, ch) in selected_edge_keys,
                })

    root_alternatives = [
        {
            "branchId": conn[0],
            "strategyName": conn[1],
            "targetNode": conn[3][0],
            "totalCost": round(evaluate_connector(conn), 2),
            "netUtility": round(max(1.0, 32.0 - evaluate_connector(conn)), 2),
            "selected": nodes["ROOT"].best_connector is not None and nodes["ROOT"].best_connector[0] == conn[0],
            "reason": (
                "Optimal minimum-cost AND-OR path for current strictness & task context"
                if (nodes["ROOT"].best_connector is not None and nodes["ROOT"].best_connector[0] == conn[0])
                else f"Higher hyper-arc cost ({round(evaluate_connector(conn), 2)}) relative to active constraints"
            ),
        }
        for conn in nodes["ROOT"].connectors
    ]

    total_cost = round(nodes["ROOT"].cost, 2)
    expected_benefit = round(sum(ACTION_CATALOG[c]["baseBenefit"] for c in unique_actions), 2)
    base_cost_sum = round(sum(ACTION_CATALOG[c]["baseCost"] for c in unique_actions), 2)
    net_utility = round(expected_benefit - base_cost_sum, 2)
    chosen_branch = nodes["ROOT"].best_connector[1] if nodes["ROOT"].best_connector else "Moderate Strategy"

    # D. Step-by-Step Action Plan
    astar_summary = ctx.get("astarSummary") or {}
    top_task_title = astar_summary.get("recommendedTaskTitle") or "your highest-priority pending task"
    step_by_step_plan: List[Dict[str, Any]] = []
    for idx, code in enumerate(unique_actions, start=1):
        meta = ACTION_CATALOG[code]
        dur_rule = "Immediate trigger"
        if code == "D":
            dur_rule = "25–90m uninterrupted focus sprint"
        elif code == "E":
            dur_rule = "Block distracting apps/domains during focus window"
        elif code == "F":
            dur_rule = "5–10m bounded social access timer"
        elif code == "C":
            dur_rule = f"Start: {top_task_title}"
        elif code == "G":
            dur_rule = "Adopt revised A* time slots before sleep"
        step_by_step_plan.append({
            "step": idx,
            "title": meta["name"],
            "category": meta["category"],
            "trigger": f"Action [{code}] under {chosen_branch}",
            "durationOrRule": dur_rule,
            "expectedBenefit": meta["description"],
        })

    # E. Time-Saving Recommendations from real website/distraction context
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
    if int(ctx.get("remainingWorkMin", 0)) > int(ctx.get("availableTimeMin", 180)):
        overage = int(ctx.get("remainingWorkMin", 0)) - int(ctx.get("availableTimeMin", 180))
        time_saving_recs.append({
            "domainOrSource": "Optional Task Backlog",
            "currentMin": overage,
            "recommendedCapMin": 0,
            "estimatedSavedMin": min(overage, 90),
            "action": "Postpone optional items via A* overload revision to protect tonight's sleep target.",
        })

    # F. 10-Category Strategy Breakdown
    strategy_breakdown = build_10_strategy_breakdown(ctx, unique_actions, chosen_branch)

    # G. Execution Priority Order
    critical_n = int(ctx.get("criticalPending", 0))
    overdue_n = int(ctx.get("overdueCount", 0))
    exec_priority: List[Dict[str, Any]] = []
    ranked_codes = sorted(
        unique_actions,
        key=lambda c: -(
            ACTION_CATALOG[c]["baseBenefit"]
            + (4.0 if c in ("H", "C") and (critical_n > 0 or overdue_n > 0) else 0.0)
            + (3.0 if c == "E" and (len(website_summary.get("exceededLimits") or []) > 0 or int(ctx.get("strictnessLevel", 2)) >= 3) else 0.0)
        ),
    )
    for rank_i, code in enumerate(ranked_codes, start=1):
        meta = ACTION_CATALOG[code]
        u_score = round(meta["baseBenefit"] - meta["baseCost"] + (3.0 if code in ("H", "C", "E", "D") else 0.0), 1)
        prio = "CRITICAL" if rank_i == 1 and (critical_n > 0 or overdue_n > 0 or len(website_summary.get("exceededLimits") or []) > 0) else (
            "HIGH" if rank_i <= 2 else ("MEDIUM" if rank_i <= 4 else "LOW")
        )
        exec_priority.append({
            "rank": rank_i,
            "actionCode": code,
            "title": meta["name"],
            "priority": prio,
            "urgencyScore": u_score,
        })

    exec_ms = round((time.perf_counter() - t0) * 1000, 2)

    explanation = (
        f"AO* evaluated {len(nodes)} AND-OR graph nodes across {len(root_alternatives)} strategy branches in "
        f"{iterations} propagation passes ({exec_ms}ms) and selected '{chosen_branch}' "
        f"(total cost={total_cost}, expected benefit={expected_benefit}, net utility=+{net_utility}) "
        f"with actions [{', '.join(unique_actions)}]."
    )

    return {
        "algorithm": "AO*",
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
        "netUtility": net_utility,
        "nodesEvaluated": len(nodes),
        "iterations": iterations,
        "executionTimeMs": exec_ms,
        "solved": nodes["ROOT"].solved,
        "feedbackApplied": feedback_notes,
        "explanation": explanation,
    }


if __name__ == "__main__":
    raw_input = sys.stdin.read()
    data = json.loads(raw_input) if raw_input.strip() else {}
    result = run_aostar(data)
    print(json.dumps(result))
