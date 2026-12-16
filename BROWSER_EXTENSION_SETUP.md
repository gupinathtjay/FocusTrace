# FocusTrace Chromium Browser Extension (`clients/browser_extension`)

## Included Manifest V3 Files
- `manifest.json` — MV3 permissions: `tabs`, `storage`, `alarms`, `notifications`, `idle`
- `background.js` — Service worker tracking active tab focus (`tabs.onActivated`, `tabs.onUpdated`, `windows.onFocusChanged`, `idle.onStateChanged`), excluding `incognito` tabs and local URLs, queuing offline domain visits, syncing batches to `POST /api/websites/sync` (`CHROME_EXTENSION` / `MEASURED`), and enforcing strict website limits via `blocked.html`
- `popup.html` & `popup.js` — Connect with Backend API base & Bearer/Firebase ID token, toggle Pause Tracking, view queued sync status and today's captured domains
- `blocked.html` & `blocked.js` — Distraction block screen shown when strict domain limits or FocusTrace strict interventions trigger

## Installation in Chrome / Edge / Brave
1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `clients/browser_extension` folder.
4. Click the extension toolbar icon, confirm API Base (`http://localhost:3000/api` for local dev), paste your FocusTrace session token, and click **Connect & Sync Extension**.

## Privacy Guarantees
- Captures **hostname/domain only** (never full paths, query parameters, page content, or form inputs).
- Automatically skips Incognito / InPrivate tabs and browser internal pages.
