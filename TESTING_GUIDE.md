# FocusTrace — Testing Guide

FocusTrace includes three layers of automated verification: Python AI unit tests, TypeScript calculation unit tests, and full end-to-end REST + SQLite + Socket.IO integration tests.

## 1. Run Python A* & AO* Unit Tests
```bash
python3 -m unittest ai_engine/test_ai_engine.py -v
```
Verifies prerequisite ordering, overload alternative schedule generation, and AO* strict-mode vs late-night strategy selection.

## 2. Run TypeScript Domain Calculation & Effectiveness Tests
```bash
npx tsx --test src/utils/calculations.test.ts src/utils/effectiveness.test.ts
```
Verifies the Discipline Score formula (`DS = 0.35P + 0.25R + 0.20S + 0.20W`), missing-data proportional re-weighting, task metric summaries, timeframe mapping, 8-category intervention outcome classification, null zero-denominator rates, and quotation ranking thresholds.

## 3. Run End-to-End API, DB & Socket.IO Integration Suites
```bash
npm test
```
Covers (`tests/integration.test.ts` and `tests/analytics.test.ts`):
- Role-based access control (`ADMIN` vs `USER`) and cross-user task isolation (`404` on foreign resource).
- Mandatory vs optional task completion verification, contextual EN/BN quote non-repetition, A* overload handling, and AO* strict-mode blocking (`E`).
- Real-time Socket.IO broadcasts (`task:completed`, `intervention:triggered`, `analytics:updated`) and zero-warning state after completing all mandatory tasks.
- Telemetry `dedupKey` and intervention `eventKey` cross-device idempotency.
- All 12 Intervention Effectiveness Analytics acceptance scenarios (focus conversion, task completion conversion, dismiss-then-complete reclassification, quotation/timeframe/level 1–4 analytics, A*/AO* historical feedback records, insufficient data safeguards, and analytics deletion policy).

## 4. Static Typecheck & Production Build
```bash
npm run lint
npm run build
```
