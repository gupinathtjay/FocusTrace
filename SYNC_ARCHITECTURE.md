# FocusTrace — Cross-Device Synchronization Architecture

FocusTrace keeps the Web Dashboard, Windows Desktop Agent, Chromium Extension, and Android App synchronized in real time using authenticated **Socket.IO** channels backed by persistent SQLite `SyncEvent` and `DeviceSession` records.

## Connection & Authentication Handshake
1. Clients connect to `/socket.io` passing the user's Bearer token (`auth.token`) and registered `deviceId` (`auth.deviceId`).
2. `server/sync.ts` validates the token via `verifyBearerToken` (Firebase `verifyIdToken` or signed preview token), rejects suspended accounts, and joins the socket exclusively to room `user:<userId>`.
3. If `deviceId` belongs to the authenticated user, the server marks the `Device` row `CONNECTED`, opens a `DeviceSession`, and emits `device:connected` to sibling clients.

## Synchronized Event Channels
Every state-mutating REST route persists a `SyncEvent` record and broadcasts to `user:<userId>`:
- `task:created`, `task:updated`, `task:completed`, `task:deleted`
- `activity:updated`
- `routine:updated`
- `schedule:updated`
- `focus:updated`
- `intervention:triggered`
- `settings:updated`
- `device:connected`, `device:disconnected`
- `context:navigate` / `context:updated` (cross-device active tab & selected task synchronization)
- `sync:completed`

## Offline Queue & Reconnection Recovery
- On the web client (`src/services/api.ts`), network failures during `POST`/`PATCH`/`PUT`/`DELETE` mutations can be queued in memory/offline queue and flushed automatically on `online` or socket reconnect.
- On reconnect, clients call `GET /api/sync/state` to reconcile missed events alongside fresh React state refreshes.
- Activity telemetry endpoints accept a unique `dedupKey` so offline retries from Windows, Android, or Chromium never double-count minutes.
