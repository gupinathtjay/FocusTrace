# FocusTrace — Chromium Browser Extension Setup (`clients/browser_extension/`)

The Manifest V3 extension (`clients/browser_extension/`) detects active tab navigations to distracting domains (`facebook.com`, `instagram.com`, `youtube.com`, `tiktok.com`), triggers `/api/interventions/attempt`, and logs domain durations to `/api/activity` with unique `dedupKey` values.

## 1. Load Unpacked in Chrome / Edge / Brave
1. Open `chrome://extensions/` in Chromium.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the `clients/browser_extension` folder.

## 2. Configure Server & Token
1. Click the **FocusTrace Guard** toolbar icon (`popup.html`).
2. Enter your FocusTrace Server URL (default `http://localhost:3000`) and Bearer Token.
3. Click **Save & Register Extension** to register a `CHROMIUM_EXTENSION` device via `POST /api/devices/register`.

## 3. How Intervention Works
- `background.js` listens to `chrome.tabs.onUpdated` and `chrome.tabs.onActivated`.
- When navigating to a distracting host, it queries `/api/interventions/attempt` (`sourcePlatform: "EXTENSION"`).
- If `intervene: true`, it opens or focuses the FocusTrace dashboard intervention overlay so the user sees pending tasks, A* next recommendation, AO* strategy, and a contextual career quote.
