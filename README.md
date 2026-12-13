# FocusTrace

Cross-device digital activity monitoring, task management, and AI productivity intervention platform powered by **Python A* Search**, **Python AO* Search**, **Socket.IO**, **SQLite + Prisma**, and **Firebase Google Authentication**.

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Push the Prisma SQLite schema and seed the 250 bilingual motivational quotations:
   ```bash
   DATABASE_URL="file:./dev.db" npx prisma db push
   DATABASE_URL="file:./dev.db" npx tsx prisma/seed.ts
   ```
3. Run unit & integration tests:
   ```bash
   python3 -m unittest ai_engine/test_ai_engine.py -v
   npm test
   ```
4. Start the full-stack server (Express + Socket.IO + Vite on port 3000):
   ```bash
   npm run dev
   ```

## Documentation Index
- [PROJECT_STATUS.md](./PROJECT_STATUS.md)
- [PROJECT_ARCHITECTURE.md](./PROJECT_ARCHITECTURE.md)
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md)
- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md)
- [SYNC_ARCHITECTURE.md](./SYNC_ARCHITECTURE.md)
- [A_STAR_IMPLEMENTATION.md](./A_STAR_IMPLEMENTATION.md)
- [AO_STAR_IMPLEMENTATION.md](./AO_STAR_IMPLEMENTATION.md)
- [WINDOWS_AGENT_SETUP.md](./WINDOWS_AGENT_SETUP.md)
- [ANDROID_SETUP.md](./ANDROID_SETUP.md)
- [BROWSER_EXTENSION_SETUP.md](./BROWSER_EXTENSION_SETUP.md)
- [FIREBASE_SETUP.md](./FIREBASE_SETUP.md)
- [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md)
- [TESTING_GUIDE.md](./TESTING_GUIDE.md)
