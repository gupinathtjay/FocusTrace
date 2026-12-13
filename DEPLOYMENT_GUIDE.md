# FocusTrace — Deployment Guide

## Environment Variables
Define these environment variables in your production environment (never commit secrets):
- `PORT=3000`
- `NODE_ENV=production`
- `DATABASE_URL="file:./dev.db"` (or persistent mounted SQLite path)
- `GEMINI_API_KEY="<optional-gemini-api-key>"` (enables `/api/assistant/ask` powered by `gemini-4-hydrogen`; core analytics work without it)
- `INITIAL_ADMIN_EMAIL="gupinath.eh@gmail.com"`
- `SESSION_SECRET="<strong-random-hex-secret>"`
- `ALLOW_PREVIEW_AUTH="false"` (recommended for public production deployments so only verified Firebase Google tokens are accepted)

## Database Migration & Seed
```bash
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
```
Seeding is idempotent and ensures `ApplicationCategory`, `WebsiteCategory`, `QuoteCategory`, 250 `MotivationalQuote` records, `ProductivityStrategy`, and `InterventionStrategy` rows exist.

## Build & Start Server
```bash
npm run build
npm run start
```
`server.ts` serves both the REST API (`/api/*`), Socket.IO real-time sync (`/socket.io`), and the compiled Vite SPA bundle (`dist/`) on port `3000`. Python 3 (`python3`) must be present in PATH so `server/services/pythonBridge.ts` can invoke `ai_engine/astar_planner.py` and `ai_engine/aostar_planner.py`.
