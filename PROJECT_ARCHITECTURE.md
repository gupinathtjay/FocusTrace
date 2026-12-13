# FocusTrace Architecture

FocusTrace uses a server-authoritative modular architecture connecting web browsers, Windows desktop agents, Chromium extensions, and Android devices through one Google-authenticated account.

```
[Web SPA (React + Chart.js)] <---> [Express + Socket.IO Server (Port 3000)] <---> [SQLite via Prisma ORM]
[Windows Agent (Python)]     <---> [REST /api/* + Bearer Token Auth]       <---> [Python AI Engine (A* & AO*)]
[Chromium Extension (MV3)]   <---> [Firebase verifyIdToken + RBAC]         <---> [Gemini 4 Hydrogen (Optional Coach)]
[Android App (Kotlin)]
```

## Directory Layout
- `server.ts`, `server/`: Express REST API, Firebase ID token verification, Socket.IO room hub, intervention engine, quote selection engine.
- `ai_engine/`: Standalone testable Python `astar_planner.py` and `aostar_planner.py`.
- `prisma/`: Normalized SQLite schema (`schema.prisma`), 250-quote bilingual dataset (`quotes_bank.ts`, `seed.ts`).
- `src/`: Modular React 19 + TypeScript + Tailwind CSS v4 frontend with 16 functional pages and lightweight Intervention Modal.
- `clients/`: Companion native Windows Python agent, Chromium MV3 extension, and Android Kotlin `UsageStatsManager` service.
