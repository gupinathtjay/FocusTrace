#!/usr/bin/env python3
"""
FocusTrace AO* Search Intervention & Productivity Strategy Optimizer.

Implements genuine AO* Search over an explicit AND-OR graph of intervention
actions (A-J) with dynamic cost/benefit evaluation, hyper-arc expansion,
backward cost propagation, and optimal solution graph extraction.
"""

from __future__ import annotations
import json
import sys
from typing import Any, Dict, List, Optional, Set, Tuple

ACTION_CATALOG = {
    "A": {"name": "Display Motivational Quotation", "baseCost": 1.0, "baseBenefit": 5.0},
    "B": {"name": "Display Pending Task Count", "baseCost": 0.8, "baseBenefit": 4.2},
    "C": {"name": "Recommend Highest-Priority A* Task", "baseCost": 1.2, "baseBenefit": 7.5},
    "D": {"name": "Offer Focused Study Session", "baseCost": 1.8, "baseBenefit": 9.0},
    "E": {"name": "Enable Temporary App Blocking", "baseCost": 3.8, "baseBenefit": 11.5},
    "F": {"name": "Set Configurable Follow-up Reminder", "baseCost": 1.4, "baseBenefit": 4.8},
    "G": {"name": "Suggest Revised A* Schedule", "baseCost": 2.0, "baseBenefit": 8.0},
    "H": {"name": "Display Deadline Warning", "baseCost": 1.3, "baseBenefit": 7.8},
    "I": {"name": "Offer Restorative Break / Sleep Guard", "baseCost": 1.0, "baseBenefit": 7.0},
    "J": {"name": "Postpone Optional Tasks", "baseCost": 1.5, "baseBenefit": 6.2},
}


class AOStarNode:
    def __init__(self, node_id: str, label: str, node_type: str, heuristic_cost: float, action_code: str | None = None):
        self.node_id = node_id
        self.label = label
        self.node_type = node_type  # OR | AND | LEAF
        self.h = heuristic_cost
        self.cost = heuristic_cost
        self.action_code = action_code
        self.solved = node_type == "LEAF"
        self.expanded = node_type == "LEAF"
        # connectors: list of (connector_id, connector_label, arc_cost, [child_node_ids])
        self.connectors: List[Tuple[str, str, float, List[str]]] = []
        self.best_connector: Optional[Tuple[str, str, float, List[str]]] = None


def build_and_or_graph(ctx: Dict[str, Any]) -> Tuple[Dict[str, AOStarNode], List[str]]:
    strictness = int(ctx.get("strictnessLevel", 2))
    pending_count = int(ctx.get("pendingTaskCount", 0))
    mandatory_pending = int(ctx.get("mandatoryPending", pending_count))
    overdue_count = int(ctx.get("overdueCount", 0))
    closest_deadline_min = ctx.get("closestDeadlineMin")
    distraction_freq = int(ctx.get("distractionFrequency", 1))
    remaining_work_min = int(ctx.get("remainingWorkMin", 60))
    available_time_min = int(ctx.get("availableTimeMin", 180))
    acceptance_rate = float(ctx.get("historicalAcceptanceRate", 0.5))
    is_late_night = bool(ctx.get("isLateNight", False))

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

    urgent_deadline = (closest_deadline_min is not None and int(closest_deadline_min) <= 180) or overdue_count > 0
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
        # Negative cost delta = better historical outcome; positive = lower historical success
        delta = (0.5 - float(rate)) * 4.5 * confidence_weight
        return round(delta, 3)

    # Dynamic net-cost (lower cost = higher utility minus friction) for leaf nodes A-J
    # Using cost = baseCost + friction - contextual_value + offset so all costs >= 0.5
    def leaf_cost(code: str) -> float:
        meta = ACTION_CATALOG[code]
        val = meta["baseBenefit"]
        friction = meta["baseCost"]

        if code == "A":
            val += 1.5 + (1.0 - acceptance_rate) * 1.2
            if quote_focus_samples >= min_sample and quote_focus_rate is not None and quote_focus_rate >= 0.5:
                val += 1.2 * min(1.0, quote_focus_samples / 10.0)
        elif code == "B":
            val += min(4.0, pending_count * 0.7)
        elif code == "C":
            val += 3.0 if mandatory_pending > 0 else 0.5
        elif code == "D":
            val += 3.5 if mandatory_pending > 0 else 0.5
            if quote_focus_samples >= min_sample and quote_focus_rate is not None and quote_focus_rate >= 0.5:
                val += 1.8 * min(1.0, quote_focus_samples / 10.0)
                feedback_notes.append(f"Boosted Quote+Focus Session utility ({round(quote_focus_rate * 100)}% over n={quote_focus_samples})")
            if is_late_night:
                friction += 4.5
        elif code == "E":
            # Blocking has high friction in gentle mode, high value in strict/deep focus or repeated distractions
            if strictness == 1:
                friction += 14.0
            elif strictness == 2:
                friction += 6.5 if distraction_freq < 3 else 2.5
            elif strictness == 3:
                val += 3.5 + min(4.0, distraction_freq * 0.8)
            else:
                val += 6.0 + min(5.0, distraction_freq * 1.0)
            # Confidence-weighted adjustment if user repeatedly overrides blocking in gentle/moderate mode (never override Level 4 constraint)
            if blocking_samples >= min_sample and blocking_override_rate is not None and blocking_override_rate > 0.55 and strictness < 4:
                friction += 3.5 * min(1.0, blocking_samples / 10.0)
                feedback_notes.append(f"Adjusted soft blocking friction due to {round(blocking_override_rate * 100)}% override rate (n={blocking_samples})")
            if is_late_night:
                val += 2.0
        elif code == "F":
            val += 2.2 if strictness <= 2 else 0.8
        elif code == "G":
            val += 5.5 if overloaded else 1.0
        elif code == "H":
            val += 6.0 if urgent_deadline else 0.4
            if deadline_warn_samples >= min_sample and deadline_warn_rate is not None and deadline_warn_rate >= 0.45:
                val += 2.0 * min(1.0, deadline_warn_samples / 10.0)
                feedback_notes.append(f"Prioritized deadline warning ({round(deadline_warn_rate * 100)}% conversion, n={deadline_warn_samples})")
            if not urgent_deadline:
                friction += 3.5
        elif code == "I":
            if is_late_night:
                val += 9.0
            else:
                friction += 6.0
        elif code == "J":
            val += 4.5 if overloaded else 0.5

        return round(max(0.5, 16.0 + friction - val), 3)

    nodes: Dict[str, AOStarNode] = {}
    for code, meta in ACTION_CATALOG.items():
        nodes[code] = AOStarNode(code, meta["name"], "LEAF", leaf_cost(code), action_code=code)

    # Intermediate OR / AND subgoals
    # OR Node: FOCUS_ENFORCEMENT -> choose Focus Session (D) OR Temp Block (E) OR Combined Focus+Block (AND_DE)
    nodes["AND_DE"] = AOStarNode("AND_DE", "Focus Session AND Temporary Block", "AND", 12.0)
    nodes["AND_DE"].connectors = [("C_DE", "Combine Session + Block", 0.5, ["D", "E"])]

    block_arc_cost = 0.8 if strictness >= 3 else 3.0
    if blocking_samples >= min_sample and blocking_override_rate is not None and blocking_override_rate > 0.6 and strictness == 3:
        block_arc_cost += 1.5
    nodes["OR_FOCUS"] = AOStarNode("OR_FOCUS", "Actionable Focus Enforcement", "OR", 6.0)
    nodes["OR_FOCUS"].connectors = [
        ("OPT_SESSION", "Offer Focus Session", 0.4, ["D"]),
        ("OPT_BLOCK", "Temporary Blocking", block_arc_cost, ["E"]),
        ("OPT_BOTH", "Session + Temp Block", 0.3 if strictness >= 3 else 4.0, ["AND_DE"]),
    ]

    # OR Node: SCHEDULE_TRIAGE -> Deadline Warning (H) OR Revised Schedule (G) OR Both + Postpone Optional (AND_HGJ)
    nodes["AND_HGJ"] = AOStarNode("AND_HGJ", "Deadline Warning AND Revised Schedule AND Postpone Optional", "AND", 14.0)
    nodes["AND_HGJ"].connectors = [("C_HGJ", "Full Overload Triage", 0.5, ["H", "G", "J"])]

    nodes["OR_TRIAGE"] = AOStarNode("OR_TRIAGE", "Schedule & Deadline Triage", "OR", 7.0)
    nodes["OR_TRIAGE"].connectors = [
        ("OPT_DEADLINE", "Deadline Warning Only", 0.6 if urgent_deadline else 3.5, ["H"]),
        ("OPT_REVISE", "Revised Schedule Only", 0.6 if overloaded else 3.5, ["G"]),
        ("OPT_OVERLOAD", "Deadline + Schedule + Postpone", 0.2 if (overloaded and urgent_deadline) else 3.0, ["AND_HGJ"]),
    ]

    # Top-level composite AND strategies under Root OR node `ROOT`
    # Hard user strictness constraints remain primary, while confidence-weighted historical success adjusts relative costs.
    nodes["STRAT_GENTLE"] = AOStarNode("STRAT_GENTLE", "Gentle Awareness Strategy", "AND", 14.0)
    nodes["STRAT_GENTLE"].connectors = [
        ("CONN_GENTLE", "Quote + Pending Count + Reminder", (0.5 if strictness == 1 else 6.0) + strategy_bonus_cost("Gentle Strategy"), ["A", "B", "F"])
    ]

    nodes["STRAT_MODERATE"] = AOStarNode("STRAT_MODERATE", "Moderate Guided Focus Strategy", "AND", 14.0)
    nodes["STRAT_MODERATE"].connectors = [
        ("CONN_MODERATE", "Quote + Pending + A* Task + Focus", (0.5 if strictness == 2 else 2.8) + strategy_bonus_cost("Moderate Strategy"), ["A", "B", "C", "OR_FOCUS"])
    ]

    nodes["STRAT_STRICT"] = AOStarNode("STRAT_STRICT", "Strict Priority & Deadline Strategy", "AND", 15.0)
    nodes["STRAT_STRICT"].connectors = [
        ("CONN_STRICT", "Quote + A* Task + Focus/Block + Triage", (0.4 if (strictness >= 3 or urgent_deadline) else 4.5) + strategy_bonus_cost("Strict Strategy"), ["A", "C", "OR_FOCUS", "OR_TRIAGE"])
    ]

    nodes["STRAT_DEEP_FOCUS"] = AOStarNode("STRAT_DEEP_FOCUS", "Deep Focus Enforcement Bundle", "AND", 16.0)
    nodes["STRAT_DEEP_FOCUS"].connectors = [
        ("CONN_DEEP", "A* Task + Session + Block + Schedule Triage", (0.2 if strictness == 4 else 5.5) + strategy_bonus_cost("Deep Focus Strategy"), ["C", "AND_DE", "OR_TRIAGE"])
    ]

    nodes["STRAT_LATE_NIGHT"] = AOStarNode("STRAT_LATE_NIGHT", "Responsible Late-Night Recovery", "AND", 12.0)
    nodes["STRAT_LATE_NIGHT"].connectors = [
        ("CONN_LATE", "Restorative Break + Revised Schedule + Postpone Optional", (0.2 if is_late_night else 25.0) + strategy_bonus_cost("Late-Night Sleep Guard"), ["A", "I", "G", "J"])
    ]

    # Dedup notes
    dedup_notes = list(dict.fromkeys(feedback_notes))
    if any(int((strategy_stats.get(k) or {}).get("sampleSize", 0)) >= min_sample for k in strategy_stats):
        dedup_notes.append(f"Applied confidence-weighted historical strategy weights (min sample n={min_sample})")

    nodes["ROOT"] = AOStarNode("ROOT", "Select Optimal Intervention Strategy", "OR", 10.0)
    nodes["ROOT"].connectors = [
        ("BRANCH_GENTLE", "Gentle Strategy", 0.0, ["STRAT_GENTLE"]),
        ("BRANCH_MODERATE", "Moderate Strategy", 0.0, ["STRAT_MODERATE"]),
        ("BRANCH_STRICT", "Strict Strategy", 0.0, ["STRAT_STRICT"]),
        ("BRANCH_DEEP", "Deep Focus Strategy", 0.0, ["STRAT_DEEP_FOCUS"]),
        ("BRANCH_LATE_NIGHT", "Late-Night Sleep Guard", 0.0, ["STRAT_LATE_NIGHT"]),
    ]

    return nodes, dedup_notes


def run_aostar(ctx: Dict[str, Any]) -> Dict[str, Any]:
    nodes, feedback_notes = build_and_or_graph(ctx)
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
        stack = [start_id]
        seen: Set[str] = set()
        while stack:
            curr = stack.pop()
            if curr in seen:
                continue
            seen.add(curr)
            node = nodes[curr]
            if node.node_type == "LEAF":
                node.solved = True
                continue

            if not node.connectors:
                continue

            if node.node_type == "OR":
                best_conn = min(node.connectors, key=evaluate_connector)
                node.best_connector = best_conn
                node.cost = round(evaluate_connector(best_conn), 3)
                node.solved = all(nodes[c].solved for c in best_conn[3])
            elif node.node_type == "AND":
                conn = node.connectors[0]
                node.best_connector = conn
                node.cost = round(evaluate_connector(conn), 3)
                node.solved = all(nodes[c].solved for c in conn[3])

            for p in parents.get(curr, set()):
                if nodes[p].expanded:
                    stack.append(p)

    # AO* main loop
    iterations = 0
    while not nodes["ROOT"].solved and iterations < 100:
        iterations += 1
        target = trace_unexpanded("ROOT", set())
        if target is None:
            break
        tnode = nodes[target]
        tnode.expanded = True
        update_ancestors(target)

    # Extract final solution graph from ROOT
    selected_nodes: List[Dict[str, Any]] = []
    solution_edges: List[Dict[str, Any]] = []
    action_codes: List[str] = []
    visited_sol: Set[str] = set()

    def collect_solution(nid: str) -> None:
        if nid in visited_sol:
            return
        visited_sol.add(nid)
        node = nodes[nid]
        selected_nodes.append({
            "id": node.node_id,
            "label": node.label,
            "type": node.node_type,
            "cost": node.cost,
            "actionCode": node.action_code,
        })
        if node.action_code:
            action_codes.append(node.action_code)
        if node.best_connector:
            cid, clabel, arc_cost, children = node.best_connector
            for ch in children:
                solution_edges.append({
                    "from": nid,
                    "to": ch,
                    "connector": clabel,
                    "arcCost": arc_cost,
                })
                collect_solution(ch)

    collect_solution("ROOT")

    # Deduplicate action codes preserving order
    unique_actions: List[str] = []
    for a in action_codes:
        if a not in unique_actions:
            unique_actions.append(a)

    # Compute alternative branch costs for transparency
    root_alternatives = [
        {
            "branchId": conn[0],
            "strategyName": conn[1],
            "targetNode": conn[3][0],
            "totalCost": round(evaluate_connector(conn), 2),
            "selected": nodes["ROOT"].best_connector is not None and nodes["ROOT"].best_connector[0] == conn[0],
        }
        for conn in nodes["ROOT"].connectors
    ]

    total_cost = round(nodes["ROOT"].cost, 2)
    net_utility = round(
        sum(ACTION_CATALOG[c]["baseBenefit"] for c in unique_actions)
        - sum(ACTION_CATALOG[c]["baseCost"] for c in unique_actions),
        2,
    )
    chosen_branch = nodes["ROOT"].best_connector[1] if nodes["ROOT"].best_connector else "Moderate Strategy"

    explanation = (
        f"AO* evaluated {len(root_alternatives)} AND-OR intervention branches over {iterations} backward propagation passes "
        f"and selected '{chosen_branch}' (cost={total_cost}, net utility={net_utility}) with actions [{', '.join(unique_actions)}]."
    )

    return {
        "algorithm": "AO*",
        "rootNode": "ROOT",
        "chosenStrategy": chosen_branch,
        "selectedActions": unique_actions,
        "actionDetails": [
            {"code": c, **ACTION_CATALOG[c]} for c in unique_actions
        ],
        "solutionGraph": {
            "nodes": selected_nodes,
            "edges": solution_edges,
        },
        "alternatives": root_alternatives,
        "totalCost": total_cost,
        "netUtility": net_utility,
        "iterations": iterations,
        "solved": nodes["ROOT"].solved,
        "feedbackApplied": feedback_notes,
        "explanation": explanation,
    }


if __name__ == "__main__":
    raw_input = sys.stdin.read()
    data = json.loads(raw_input) if raw_input.strip() else {}
    result = run_aostar(data)
    print(json.dumps(result))
