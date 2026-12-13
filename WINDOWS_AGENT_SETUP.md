# FocusTrace — Windows Desktop Agent Setup (`clients/windows_agent/`)

The Windows Desktop Agent monitors the active foreground application locally with user consent, posts activity heartbeats (`dedupKey`-protected), and polls `/api/interventions/attempt` when a configured distracting application launches.

> **Platform Honesty Notice**: A browser web app cannot inspect OS processes. You must run this Python agent directly on Windows 10/11.

## 1. Prerequisites
- Python 3.10+ on Windows 10/11
- Dependencies from `clients/windows_agent/requirements.txt`:
  ```bash
  pip install -r clients/windows_agent/requirements.txt
  ```

## 2. Configure & Launch
Set your server URL and Firebase/session Bearer token:
```powershell
$env:FOCUSTRACE_API_BASE = "https://your-focustrace-host/api"
$env:FOCUSTRACE_TOKEN = "<your-bearer-token>"
python clients/windows_agent/focustrace_agent.py
```

## 3. Capabilities & Behavior
- Registers a `WINDOWS` device via `POST /api/devices/register`.
- Tracks foreground window transitions via `win32gui` / `psutil`.
- Checks distracting app names against FocusTrace backend when focused and displays a local prompt / opens the FocusTrace dashboard intervention view if mandatory tasks remain incomplete.
- Respects `monitoringPaused` (stops logging when server returns `409`).
