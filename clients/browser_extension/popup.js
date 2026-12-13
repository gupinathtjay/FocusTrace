document.getElementById('saveBtn').addEventListener('click', async () => {
  const apiBase = document.getElementById('apiBase').value.trim().replace(/\/$/, '');
  const authToken = document.getElementById('authToken').value.trim();
  if (!apiBase || !authToken) return;

  const res = await fetch(`${apiBase}/devices/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
    body: JSON.stringify({
      name: 'Chromium Browser Guard',
      deviceType: 'CHROMIUM_EXTENSION',
      os: navigator.platform || 'Desktop Browser',
      browserOrVersion: 'Manifest-V3-1.0',
    }),
  });
  const data = await res.json();
  if (res.ok && data.device) {
    await chrome.storage.local.set({ apiBase, authToken, deviceId: data.device.id });
    document.getElementById('status').textContent = 'Connected to FocusTrace.';
  } else {
    document.getElementById('status').textContent = 'Connection failed.';
  }
});
