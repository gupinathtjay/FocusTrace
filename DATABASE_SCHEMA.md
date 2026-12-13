# FocusTrace — Database Schema Reference

FocusTrace uses **Prisma ORM** with **SQLite** (`prisma/schema.prisma`), structured around 43 normalized models with explicit foreign-key cascades and composite indexes for user-scoped queries.

## Entity Groups

### 1. Identity, Settings & RBAC
- **User**: `id`, `firebaseUid` (unique), `email` (unique), `role` (`USER` | `ADMIN`), `status` (`ACTIVE` | `SUSPENDED`), `isDemoAccount`, timestamps. Initial admin (`gupinath.eh@gmail.com`) is promoted automatically on verified sign-in.
- **UserProfile**: `displayName`, `photoUrl`, `bio`, `careerGoal`, `dailyStudyGoalM`, `dailyWorkGoalM`, `socialLimitM`, `targetSleepH`.
- **UserSettings**: `timezone` (default `Asia/Dhaka`), `language` (`en` | `bn`), `monitoringPaused`, `consentGranted`, `theme`, `activeDashboardTab`, `selectedTaskId`, `sleepWindowStart`, `wakeWindowTarget`, `observationWindowMin`, `deleteAnalyticsWithActivity`, notification toggles.
- **UserInterventionSettings**: `strictnessLevel` (`1..4`), `enabled`, `interveneOnMandatoryOnly`, `snoozeDurationMin`, `blockDurationMin`, `allowEmergencyOverride`, `debounceWindowSec`, `distractingApps` (JSON), `distractingWebsites` (JSON), `preferredQuoteLang`.
- **AdminAuditLog**: Immutable log of admin actions (`USER_ACCOUNT_UPDATED`, target user, JSON details).

### 2. Multi-Device & Synchronization
- **Device**: `userId`, `name`, `deviceType` (`WEB` | `WINDOWS` | `ANDROID` | `CHROMIUM_EXTENSION`), `os`, `browserOrVersion`, `status`, `monitoringEnabled`, `permissionsJson`, `lastSyncAt`, `lastActivityText`.
- **DeviceSession**: Active/historical Socket.IO sessions bound to `deviceId` and `socketId`.
- **SyncEvent**: Persistent audit stream of emitted synchronization events (`task:created`, `task:updated`, `task:completed`, `activity:updated`, `focus:updated`, `intervention:triggered`, etc.).

### 3. Digital Activity, Applications & Websites
- **ApplicationCategory** & **WebsiteCategory**: Seeded categories (`productive`, `entertainment`, `communication`, `utility`).
- **Application**: Per-user app rollup (`@@unique([userId, name])`, `isDistracting`, `dailyLimitMin`, `totalMinutes`, `launchCount`).
- **WebsiteVisit**: Domain-level time/visit logs with optional unique `dedupKey`.
- **ActivityLog**: Unified telemetry ledger (`APPLICATION` | `WEBSITE` | `FOCUS_SESSION` | `ROUTINE`), `sourceOrigin` (`WINDOWS_AGENT` | `ANDROID_APP` | `EXTENSION` | `WEB` | `DEMO`), and unique `dedupKey` preventing duplicate ingestion.

### 4. Tasks, Routine & Focus Sessions
- **Task**: `title`, `category`, `taskNature` (`MANDATORY` | `OPTIONAL` | `HABIT` | `CAREER_GOAL`), `priority`, `status` (`PENDING` | `IN_PROGRESS` | `COMPLETED`), `estimatedMinutes`, `completedMinutes`, `deadline`, `scheduledDate`, `prerequisiteTaskId`, `sourceDevice`.
- **TaskReminder**, **TaskProgress**, **DailyTaskSnapshot**: Deadline reminders, incremental minute logs, and daily completion snapshots.
- **DailyRoutine**, **SleepRecord**, **AlarmRecord**: Sleep duration, scheduled alarm vs actual wake time, snooze count, first phone pickup delay, and `dataOrigin` (`MANUAL` | `AUTO_ANDROID`).
- **StudySession** & **FocusSession**: Planned vs actual duration, pause/resume timestamps, and task/intervention linkage.

### 5. Analytics, AI Planning & Interventions
- **DisciplineScore** (`@@unique([userId, dateKey])`): Total `disciplineScore` plus `productivityScore` (P), `distractionControlScore` (R), `sleepConsistencyScore` (S), `wakeupDisciplineScore` (W), `missingDataFlags`, and `policyNote`.
- **ProductivityReport**, **DailySchedule**, **OptimizedSchedule**, **AStarPlanningResult**, **ProductivityStrategy**, **AOStarResult**, **AOStarPlanningResult**.
- **QuoteCategory**, **MotivationalQuote**, **QuoteDisplayHistory**: 8 categories (`A`–`H`), 250 bilingual EN+BN quotations, and per-user anti-repetition display history.
- **InterventionStrategy**, **InterventionEvent** (with `deviceId`, `dateKey`, `timeOfDay`, `eventKey` idempotency key, outcome booleans, `returnToFocusSec`), **InterventionResult**, **Notification**.

### 6. Intervention Effectiveness Analytics (Section 19)
- **InterventionOutcome**: 8-category deterministic classification (`SUCCESSFUL_INTERVENTION`, `TASK_COMPLETION`, `PARTIAL_SUCCESS`, `SNOOZED`, `DISMISSED`, `CONTINUED_DISTRACTION`, `EXPIRED`, `INCONCLUSIVE`), `returnToFocusSec`, `taskInitiationSec`, configurable `observationWindowMin`.
- **InterventionMetric**: Cached period aggregates (`7d`, `30d`, `90d`, `all`) storing counts, numerators, and null-safe conversion percentages.
- **QuotationPerformance**: Per-quote display, focus conversion, completion, return time, and confidence metrics (`INSUFFICIENT | LOW | MODERATE | HIGH`).
- **StrategyPerformance**: Comparative metrics across strictness levels `1–4` and AO* strategy branches.
- **FocusSessionOutcome**: Links `FocusSession` completion and time-to-start to triggering `InterventionEvent`.
- **DailyInterventionSummary**, **WeeklyInterventionSummary**, **MonthlyInterventionSummary**: Time-series trend summaries.
- **PersonalizedInsight**: Evidence-backed insights stamped with `sampleSize`, `periodLabel`, and `confidence`.
- **AlgorithmFeedbackRecord**: Audit log of historical evidence snapshots fed into A* and AO* planners.
