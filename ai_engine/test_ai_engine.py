import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from astar_planner import run_astar
from aostar_planner import run_aostar


class TestFocusTraceAIEngine(unittest.TestCase):
    def test_astar_respects_prerequisites_and_deadlines(self):
        payload = {
            "currentTimeMin": 540,  # 09:00
            "sleepStartMin": 1380,  # 23:00
            "fixedCommitments": [{"title": "Lecture", "startMin": 600, "endMin": 660}],
            "tasks": [
                {
                    "id": "t1",
                    "title": "Read COA Chapter 3",
                    "priority": "MEDIUM",
                    "taskNature": "MANDATORY",
                    "estimatedMinutes": 45,
                    "deadlineMin": 900,
                },
                {
                    "id": "t2",
                    "title": "Complete COA Assignment",
                    "priority": "HIGH",
                    "taskNature": "MANDATORY",
                    "estimatedMinutes": 60,
                    "deadlineMin": 720,
                    "prerequisiteTaskId": "t1",
                },
            ],
        }
        res = run_astar(payload)
        self.assertTrue(res["feasible"])
        seq_ids = [s["taskId"] for s in res["recommendedSequence"]]
        self.assertEqual(seq_ids, ["t1", "t2"])
        self.assertGreaterEqual(res["nodesExpanded"], 2)

    def test_astar_handles_overload_with_revised_schedule(self):
        payload = {
            "currentTimeMin": 1200,  # 20:00
            "sleepStartMin": 1320,  # 22:00 (only 120 min available)
            "fixedCommitments": [],
            "tasks": [
                {"id": "a", "title": "Urgent Exam Review", "priority": "HIGH", "taskNature": "MANDATORY", "estimatedMinutes": 90, "deadlineMin": 1300},
                {"id": "b", "title": "Optional Reading", "priority": "LOW", "taskNature": "OPTIONAL", "estimatedMinutes": 60, "deadlineMin": 1400},
                {"id": "c", "title": "Side Project Cleanup", "priority": "LOW", "taskNature": "OPTIONAL", "estimatedMinutes": 60, "deadlineMin": 1400},
            ],
        }
        res = run_astar(payload)
        self.assertFalse(res["feasible"])
        self.assertIsNotNone(res["alternativeSchedule"])
        scheduled_ids = [s["taskId"] for s in res["scheduledSlots"]]
        self.assertIn("a", scheduled_ids)
        self.assertGreaterEqual(len(res["deferredTasks"]), 1)

    def test_aostar_selects_strict_vs_gentle_vs_late_night(self):
        gentle = run_aostar({"strictnessLevel": 1, "pendingTaskCount": 1, "mandatoryPending": 1, "isLateNight": False})
        self.assertEqual(gentle["chosenStrategy"], "Gentle Strategy")
        self.assertTrue(gentle["solved"])

        strict = run_aostar({
            "strictnessLevel": 3,
            "pendingTaskCount": 4,
            "mandatoryPending": 4,
            "overdueCount": 1,
            "closestDeadlineMin": 90,
            "distractionFrequency": 5,
            "remainingWorkMin": 240,
            "availableTimeMin": 120,
            "isLateNight": False,
        })
        self.assertIn(strict["chosenStrategy"], ["Strict Strategy", "Deep Focus Strategy"])
        self.assertIn("E", strict["selectedActions"])

        late = run_aostar({
            "strictnessLevel": 2,
            "pendingTaskCount": 3,
            "mandatoryPending": 2,
            "isLateNight": True,
        })
        self.assertEqual(late["chosenStrategy"], "Late-Night Sleep Guard")
        self.assertIn("I", late["selectedActions"])

    def test_astar_applies_historical_feedback_without_breaking_constraints(self):
        payload = {
            "currentTimeMin": 540,
            "sleepStartMin": 1380,
            "fixedCommitments": [],
            "tasks": [
                {
                    "id": "long1",
                    "title": "Deep OS Lab Implementation",
                    "category": "coding",
                    "priority": "MEDIUM",
                    "taskNature": "MANDATORY",
                    "estimatedMinutes": 90,
                    "deadlineMin": 1200,
                },
                {
                    "id": "delayed1",
                    "title": "Database Indexing Notes",
                    "category": "study",
                    "priority": "MEDIUM",
                    "taskNature": "MANDATORY",
                    "estimatedMinutes": 35,
                    "deadlineMin": 900,
                },
            ],
            "historicalFeedback": {
                "maxBlockMinutes": 45,
                "delayedTaskIds": ["delayed1"],
                "recommendSplitTaskIds": ["long1"],
                "preferredCategoryWindows": {"study": "morning"},
            },
        }
        res = run_astar(payload)
        self.assertTrue(res["feasible"])
        self.assertLessEqual(res["suggestedSessionMin"], 45)
        self.assertTrue(any("splitting" in w.lower() for w in res["deadlineWarnings"]))
        self.assertGreaterEqual(len(res["feedbackApplied"]), 1)
        # Delayed mandatory task gets scheduled first
        self.assertEqual(res["recommendedTaskId"], "delayed1")

    def test_aostar_uses_feedback_with_threshold_and_preserves_level4(self):
        # Under Level 4 deep focus, even high blocking override rate must preserve user strictness constraint
        deep_focus = run_aostar({
            "strictnessLevel": 4,
            "pendingTaskCount": 3,
            "mandatoryPending": 3,
            "isLateNight": False,
            "historicalFeedback": {
                "minSampleThreshold": 3,
                "blockingOverrideRate": 0.9,
                "blockingSamples": 8,
                "quotePlusFocusConversionRate": 0.75,
                "quoteFocusSamples": 6,
            },
        })
        self.assertEqual(deep_focus["chosenStrategy"], "Deep Focus Strategy")
        self.assertIn("E", deep_focus["selectedActions"])

        # Below sample threshold, weak evidence must not force feedback notes
        below_thresh = run_aostar({
            "strictnessLevel": 2,
            "pendingTaskCount": 2,
            "mandatoryPending": 2,
            "isLateNight": False,
            "historicalFeedback": {
                "minSampleThreshold": 3,
                "blockingOverrideRate": 1.0,
                "blockingSamples": 1,
                "quotePlusFocusConversionRate": 1.0,
                "quoteFocusSamples": 1,
            },
        })
        self.assertEqual(below_thresh["feedbackApplied"], [])

        # Above threshold in moderate mode: blocking friction adjusts when override rate is high
        above_thresh = run_aostar({
            "strictnessLevel": 3,
            "pendingTaskCount": 3,
            "mandatoryPending": 2,
            "isLateNight": False,
            "historicalFeedback": {
                "minSampleThreshold": 3,
                "blockingOverrideRate": 0.85,
                "blockingSamples": 10,
                "quotePlusFocusConversionRate": 0.8,
                "quoteFocusSamples": 8,
            },
        })
        self.assertGreaterEqual(len(above_thresh["feedbackApplied"]), 1)

    def test_astar_respects_custom_durations_zero_remaining_and_external_prereq(self):
        payload = {
            "currentTimeMin": 600,
            "sleepStartMin": 1380,
            "fixedCommitments": [],
            "tasks": [
                {
                    "id": "custom1",
                    "title": "Custom 37m Review",
                    "priority": "HIGH",
                    "taskNature": "MANDATORY",
                    "estimatedMinutes": 37,
                    "remainingMinutes": 37,
                    "prerequisiteTaskId": "completed-yesterday-id",
                },
                {
                    "id": "custom2",
                    "title": "Custom 95m Architecture",
                    "priority": "MEDIUM",
                    "taskNature": "MANDATORY",
                    "estimatedMinutes": 95,
                    "remainingMinutes": 95,
                },
                {
                    "id": "wrapup",
                    "title": "Nearly Done Task",
                    "priority": "LOW",
                    "taskNature": "OPTIONAL",
                    "estimatedMinutes": 60,
                    "remainingMinutes": 0,
                },
            ],
        }
        res = run_astar(payload)
        self.assertTrue(res["feasible"])
        self.assertEqual(res["recommendedTaskId"], "custom1")
        self.assertEqual(res["suggestedSessionMin"], 37)
        # 37 + 95 + 5 (wrapup minimum) = 137m total (did not revert wrapup to 60m)
        self.assertEqual(res["totalWorkloadMin"], 137)
        slot_durations = {s["taskId"]: s["durationMin"] for s in res["scheduledSlots"]}
        self.assertEqual(slot_durations["custom1"], 37)
        self.assertEqual(slot_durations["custom2"], 95)
        self.assertEqual(slot_durations["wrapup"], 5)

    def test_astar_10_tasks_critical_preferred_window_and_long_duration(self):
        tasks = [
            {
                "id": "crit1",
                "title": "Submit Critical Thesis Chapter",
                "priority": "CRITICAL",
                "taskNature": "MANDATORY",
                "estimatedMinutes": 300,
                "remainingMinutes": 300,
                "deadlineMin": 1260,
                "preferredStartTimeMin": 540,
                "preferredEndTimeMin": 900,
            },
        ]
        for i in range(1, 10):
            tasks.append({
                "id": f"task-{i}",
                "title": f"Support Module {i}",
                "priority": "HIGH" if i <= 3 else ("MEDIUM" if i <= 6 else "LOW"),
                "taskNature": "MANDATORY" if i <= 4 else "OPTIONAL",
                "estimatedMinutes": 30,
                "remainingMinutes": 30,
            })

        res = run_astar({
            "currentTimeMin": 540,
            "sleepStartMin": 1380,
            "fixedCommitments": [],
            "tasks": tasks,
        })
        self.assertEqual(res["totalTasksProcessed"], 10)
        self.assertGreaterEqual(res["executionTimeMs"], 0.0)
        slot_durations = {s["taskId"]: s["durationMin"] for s in res["scheduledSlots"]}
        self.assertEqual(slot_durations["crit1"], 300)
        self.assertEqual(res["recommendedTaskId"], "crit1")
        self.assertEqual(res["priorityRankings"][0]["taskId"], "crit1")
        self.assertEqual(res["priorityRankings"][0]["preferredWindow"], "09:00–15:00")
        self.assertTrue(len(res["priorityRankings"][0]["schedulingExplanation"]) > 10)

    def test_astar_past_sleep_cutoff_honesty(self):
        res = run_astar({
            "currentTimeMin": 1410,  # 23:30
            "sleepStartMin": 1380,   # 23:00
            "allowEmergencyExtension": False,
            "fixedCommitments": [],
            "tasks": [
                {"id": "t1", "title": "Late Review", "priority": "CRITICAL", "taskNature": "MANDATORY", "estimatedMinutes": 45},
            ],
        })
        self.assertEqual(res["availableMinutes"], 0)
        self.assertFalse(res["feasible"])
        self.assertEqual(res["recommendedSequence"], [])
        self.assertEqual(len(res["deferredTasks"]), 1)
        self.assertIn("sleep cutoff", res["explanation"].lower())

    def test_aostar_all_13_outputs_10_strategies_and_problem_detection(self):
        res = run_aostar({
            "strictnessLevel": 3,
            "pendingTaskCount": 6,
            "mandatoryPending": 4,
            "criticalPending": 2,
            "overdueCount": 1,
            "closestDeadlineMin": 75,
            "distractionFrequency": 4,
            "remainingWorkMin": 310,
            "availableTimeMin": 180,
            "historicalAcceptanceRate": 0.52,
            "isLateNight": False,
            "astarSummary": {"feasible": False, "recommendedTaskTitle": "Critical Project", "deferredCount": 2},
            "websiteSummary": {
                "distractingMin": 95,
                "socialMediaMin": 50,
                "entertainmentMin": 45,
                "productiveMin": 60,
                "topDistractingDomain": "youtube.com",
                "exceededLimits": [{"domain": "youtube.com", "usedMin": 45, "limitMin": 30}],
            },
            "dailyGoalTargetMin": 240,
            "dailyProductiveMin": 80,
        })
        self.assertTrue(res["solved"])
        self.assertGreaterEqual(len(res["detectedProblems"]), 3)
        self.assertTrue(bool(res["problemSeveritySummary"]))
        self.assertEqual(len(res["strategyBreakdown"]), 10)
        self.assertGreaterEqual(len(res["stepByStepActionPlan"]), 1)
        self.assertGreaterEqual(len(res["timeSavingRecommendations"]), 1)
        self.assertGreaterEqual(len(res["executionPriorityOrder"]), 1)
        self.assertGreaterEqual(len(res["solutionGraph"]["nodes"]), 6)
        self.assertGreaterEqual(len(res["solutionGraph"]["edges"]), 5)
        self.assertGreaterEqual(len(res["alternatives"]), 3)
        self.assertGreaterEqual(res["executionTimeMs"], 0.0)


if __name__ == "__main__":
    unittest.main()


