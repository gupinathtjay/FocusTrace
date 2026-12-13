#!/usr/bin/env python3
"""
FocusTrace Windows Desktop Monitoring Agent
Requires explicit user consent and FocusTrace Bearer token.
Monitors active foreground window title/process on Windows using ctypes/psutil
and synchronizes activity & distraction launch checks with the FocusTrace backend.
"""

import ctypes
import os
import sys
import time
import uuid
import requests

API_BASE = os.environ.get("FOCUSTRACE_API_URL", "http://localhost:3000/api").rstrip("/")
BEARER_TOKEN = os.environ.get("FOCUSTRACE_TOKEN", "")
POLL_INTERVAL_SEC = 5
DISTRACTING_APPS = {"facebook", "instagram", "youtube", "tiktok"}


def get_active_window_info():
    if sys.platform != "win32":
        return None, None
    user32 = ctypes.windll.user32
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None, None
    length = user32.GetWindowTextLengthW(hwnd)
    buf = ctypes.create_unicode_buffer(length + 1)
    user32.GetWindowTextW(hwnd, buf, length + 1)
    title = buf.value

    pid = ctypes.c_ulong()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    proc_name = f"pid:{pid.value}"
    try:
        import psutil
        proc_name = psutil.Process(pid.value).name()
    except Exception:
        pass
    return proc_name, title


def classify_app(proc_name: str, title: str):
    haystack = f"{proc_name} {title}".lower()
    for target in DISTRACTING_APPS:
        if target in haystack:
            return target.capitalize(), "entertainment"
    if any(k in haystack for k in ("code", "pycharm", "idea", "terminal", "docs", "word", "github")):
        return proc_name or "Productivity App", "productive"
    if any(k in haystack for k in ("whatsapp", "telegram", "slack", "teams", "discord")):
        return proc_name or "Communication", "communication"
    return proc_name or "Desktop App", "utility"


def register_windows_device(headers):
    res = requests.post(
        f"{API_BASE}/devices/register",
        headers=headers,
        json={
            "name": os.environ.get("COMPUTERNAME", "Windows Workstation"),
            "deviceType": "WINDOWS",
            "os": "Windows 10/11",
            "browserOrVersion": "FocusTrace-Agent-1.0",
            "permissions": {"foregroundWindowMonitoring": True},
        },
        timeout=8,
    )
    res.raise_for_status()
    return res.json()["device"]["id"]


def trigger_intervention(headers, app_name: str, launch_sig: str):
    res = requests.post(
        f"{API_BASE}/interventions/attempt",
        headers=headers,
        json={
            "appName": app_name,
            "sourcePlatform": "WINDOWS",
            "launchSignature": launch_sig,
        },
        timeout=8,
    )
    if res.ok:
        data = res.json()
        if data.get("intervene"):
            print(f"\n[FocusTrace Guard] Opened {app_name} — {data.get('metrics', {}).get('pendingTasks', 0)} pending tasks.")
            if data.get("quote"):
                print(f"Quote: \"{data['quote']['text']}\"")
            if data.get("recommendedTask"):
                print(f"A* Next Task: {data['recommendedTask']['title']} ({data['recommendedTask']['remainingMinutes']}m)")


def main():
    if not BEARER_TOKEN:
        print("Error: set FOCUSTRACE_TOKEN environment variable before running the Windows agent.")
        sys.exit(1)

    headers = {"Authorization": f"Bearer {BEARER_TOKEN}", "Content-Type": "application/json"}
    device_id = register_windows_device(headers)
    print(f"FocusTrace Windows Agent active (deviceId={device_id}). Press Ctrl+C to stop.")

    last_app = None
    last_cat = "utility"
    session_start = time.time()

    try:
        while True:
            proc, title = get_active_window_info()
            if proc or title:
                app_name, cat = classify_app(proc or "", title or "")
                if app_name != last_app:
                    # Flush previous window duration
                    if last_app:
                        elapsed = max(1, int(time.time() - session_start))
                        requests.post(
                            f"{API_BASE}/activity",
                            headers=headers,
                            json={
                                "deviceId": device_id,
                                "sourceType": "APPLICATION",
                                "appOrDomain": last_app,
                                "categorySlug": last_cat,
                                "durationSec": elapsed,
                                "sourceOrigin": "WINDOWS_AGENT",
                                "dedupKey": f"win-{device_id}-{int(session_start)}-{uuid.uuid4().hex[:6]}",
                            },
                            timeout=8,
                        )
                    last_app = app_name
                    last_cat = cat
                    session_start = time.time()
                    if cat == "entertainment":
                        trigger_intervention(headers, app_name, f"win-{app_name}-{int(session_start // 15)}")
            time.sleep(POLL_INTERVAL_SEC)
    except KeyboardInterrupt:
        print("FocusTrace Windows Agent stopped cleanly.")


if __name__ == "__main__":
    main()
