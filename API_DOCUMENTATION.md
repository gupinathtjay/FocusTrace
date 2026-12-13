# FocusTrace — REST & Real-Time API Documentation

All protected endpoints require an `Authorization: Bearer <token>` header containing either a verified Firebase ID token or a server-issued preview session token (`ft_prev_*`). Admin endpoints additionally require `role === "ADMIN"` enforced via `requireAdmin`.

## 1. Authentication & User Profile
- `POST /api/auth/session` — Verifies Bearer Firebase token and upserts User, Profile, Settings, and InterventionSettings.
- `POST /api/auth/preview-session` — Issues signed HMAC preview token for interactive/automated evaluation (`mode`: `scholar` | `admin` | `secondary`, `seedSample`: boolean). Disabled when `ALLOW_PREVIEW_AUTH=false`.
- `GET /api/users/me` — Returns authenticated user profile and settings.
- `PATCH /api/users/me/profile` — Updates `displayName`, `bio`, `careerGoal`, and daily study/work/social/sleep targets.
- `GET /api/settings` / `PATCH /api/settings` — Updates timezone, language (`en` | `bn`), monitoring pause, sleep window, strictness level (`1..4`), distracting app/domain lists, snooze/block durations.

## 2. Cross-Device Sync & Devices
- `GET /api/devices` — Lists registered devices and active Socket.IO sessions.
- `POST /api/devices/register` — Registers or updates a `WEB`, `WINDOWS`, `ANDROID`, or `CHROMIUM_EXTENSION` client.
- `PATCH /api/devices/:id` / `DELETE /api/devices/:id` — Toggles monitoring or removes device.
- `GET /api/sync/state` — Returns recent `SyncEvent` rows, devices, and server timestamp for reconnect recovery.

## 3. Tasks, Routines & Focus Sessions
- `GET /api/tasks?date=YYYY-MM-DD` — Lists tasks owned by the user plus deterministic daily metrics.
- `POST /api/tasks` — Creates task with category, nature (`MANDATORY`, `OPTIONAL`, `HABIT`, `CAREER_GOAL`), priority, estimated minutes, deadline, and prerequisite task ID.
- `PATCH /api/tasks/:id` / `DELETE /api/tasks/:id` — Updates task status/progress, recomputes Discipline Score, and emits `task:updated` / `task:completed` / `task:deleted`.
- `GET /api/reminders` — Lists scheduled task deadline reminders.
- `GET /api/routines` / `POST /api/routines` — Logs or updates sleep/wake/alarm snooze discipline data.
- `GET /api/focus-sessions` / `POST /api/focus-sessions` / `PATCH /api/focus-sessions/:id` — Starts, pauses, completes, or abandons focus sessions; completion logs productive `ActivityLog` and updates task progress + Discipline Score.

## 4. Activity, Apps & Websites
- `GET /api/activity?days=7` — Returns aggregated screen time, category totals, daily series, and recent logs.
- `POST /api/activity` — Ingests telemetry from Web/Windows/Android/Extension with `dedupKey` deduplication. Returns `409` if monitoring is paused.
- `DELETE /api/activity?mode=demo|all` — Clears demo-seeded or all user activity logs.
- `POST /api/activity/sample-seed` — Seeds non-destructive realistic sample study data on demand.
- `GET /api/applications` / `POST /api/applications` / `PATCH /api/applications/:id` / `DELETE /api/applications/:id` — Manages per-app categories, distracting flags, and daily limits.
- `GET /api/websites` — Returns domain-aggregated browsing usage and recent visits.

## 5. AI Planners, Interventions, Quotations & Discipline
- `POST /api/astar/optimize` & `GET /api/astar/latest` — Runs Python A* search (`ai_engine/astar_planner.py`) over pending tasks, prerequisites, sleep bounds, and fixed commitments.
- `POST /api/aostar/plan` & `GET /api/aostar/latest` — Runs Python AO* search (`ai_engine/aostar_planner.py`) over intervention AND-OR action graph (`A`–`J`).
- `POST /api/interventions/attempt` — Evaluates distracting app/site launch against daily task status, snooze/block cooldowns, A* next task (with historical feedback), AO* strategy (with confidence-weighted feedback), and contextual EN/BN quotation. Supports `deviceId` and idempotent `eventKey`.
- `POST /api/interventions/:id/respond` — Records user response (`COMPLETE_TASK`, `START_FOCUS`, `VIEW_TASKS`, `SNOOZE`, `DISMISS`, `CONTINUE`, `TEMP_BLOCK`) and recomputes intervention outcomes.
- `GET /api/interventions/history` — Lists recent intervention triggers and outcomes.
- `GET /api/analytics/interventions` — Returns filtered Intervention Effectiveness Analytics across `range` (`today|7d|30d|90d|custom`), `startDate`, `endDate`, `appName`, `quoteCategory`, `strictnessLevel`, and `deviceId`, including 8-category outcomes, quotation & timeframe & level 1–4 comparisons, 7×5 heatmap, A*/AO* feedback logs, and evidence-based insights.
- `POST /api/analytics/interventions/recompute` — Deterministically recomputes outcomes, daily/weekly/monthly rollups, and A*/AO* feedback records.
- `GET /api/quotes` / `POST /api/quotes/custom` / `POST /api/quotes/contextual` — Queries the 250-quote career bank, creates user quotes, or fetches a contextual non-repeating quote.
- `GET /api/discipline` — Recomputes and returns today's Discipline Score (`0.35P + 0.25R + 0.20S + 0.20W`) plus 30-day history.
- `GET /api/schedule` / `PUT /api/schedule` — Reads or saves fixed daily time blocks.
- `GET /api/reports` — Returns task metrics, activity breakdown, intervention acceptance rate, focus completion rate, and score history.
- `GET /api/assistant/summary` & `POST /api/assistant/ask` — Deterministic productivity insights plus optional server-side Gemini (`gemini-4-hydrogen`) grounded guidance.
- `GET /api/notifications` & `PATCH /api/notifications/:id/read` — Lists and acknowledges alerts.

## 6. Administrator Endpoints (`ADMIN` only)
- `GET /api/admin/overview?q=...` — System telemetry, registered user accounts, and audit logs.
- `PATCH /api/admin/users/:id` — Updates user `role` or `status` and records an `AdminAuditLog` entry.
