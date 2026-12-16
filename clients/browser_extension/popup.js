async function renderPopupState() {
  const data = await chrome.storage.local.get([
    'apiBase',
    'authToken',
    'deviceId',
    'trackingPaused',
    'pendingVisits',
    'lastSyncAt',
    'todayLocalUsageSec',
  ]);

  if (data.apiBase) document.getElementById('apiBase').value = data.apiBase;
  const pauseBtn = document.getElementById('pauseBtn');
  pauseBtn.textContent = data.trackingPaused ? 'Resume Domain Tracking' : 'Pause Domain Tracking';

  const summary = document.getElementById('usageSummary');
  const todayMap = data.todayLocalUsageSec || {};
  const entries = Object.entries(todayMap)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 4);

  const pendingCount = Array.isArray(data.pendingVisits) ? data.pendingVisits.length : 0;
  const lines = [
    `Status: ${data.deviceId ? 'Connected' : 'Not linked'} · ${data.trackingPaused ? 'PAUSED' : 'Active'}`,
    `Queued visits: ${pendingCount}${data.lastSyncAt ? ` · Last sync ${new Date(data.lastSyncAt).toLocaleTimeString()}` : ''}`,
    entries.length > 0
      ? `Today (extension): ${entries.map(([d, s]) => `${d} (${Math.max(1, Math.round(s / 60))}m)`).join(', ')}`
      : 'No active domains captured yet today.',
  ];
  summary.textContent = lines.join('\n');
  summary.style.whiteSpace = 'pre-line';
}

document.getElementById('saveBtn').addEventListener('click', async () => {
  const apiBase = document.getElementById('apiBase').value.trim().replace(/\/$/, '');
  const authToken = document.getElementById('authToken').value.trim();
  const statusEl = document.getElementById('status');
  if (!apiBase || !authToken) {
    statusEl.textContent = 'Enter both API base and Bearer token.';
    return;
  }

  try {
    const res = await fetch(`${apiBase}/devices/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        name: 'Chromium Browser Guard',
        deviceType: 'CHROMIUM_EXTENSION',
        os: navigator.platform || 'Desktop Browser',
        browserOrVersion: 'Manifest-V3-2.0',
      }),
    });
    const data = await res.json();
    if (res.ok && data.device) {
      await chrome.storage.local.set({ apiBase, authToken, deviceId: data.device.id });
      statusEl.textContent = 'Connected to FocusTrace.';
      await renderPopupState();
    } else {
      statusEl.textContent = data.error || 'Connection failed.';
    }
  } catch {
    statusEl.textContent = 'Unable to reach FocusTrace backend.';
  }
});

document.getElementById('pauseBtn').addEventListener('click', async () => {
  const { trackingPaused } = await chrome.storage.local.get(['trackingPaused']);
  await chrome.storage.local.set({ trackingPaused: !trackingPaused });
  await renderPopupState();
});

renderPopupState();
