const params = new URLSearchParams(window.location.search);
const domain = params.get('domain') || 'this website';
const used = params.get('used');
const limit = params.get('limit');
const reason = params.get('reason');

document.getElementById('headline').textContent = `${domain} is blocked by FocusTrace`;
if (used && limit) {
  document.getElementById('details').textContent =
    `You have reached your daily limit of ${limit} minutes on ${domain} (${used}m used today).`;
} else if (reason) {
  document.getElementById('details').textContent =
    `FocusTrace strict mode paused access to ${domain} while critical tasks remain pending (${reason}).`;
}

document.getElementById('metaInfo').textContent = `Domain: ${domain} · Privacy: Domain-only telemetry (Incognito excluded)`;

document.getElementById('openDashboardBtn').addEventListener('click', async () => {
  const { apiBase } = await chrome.storage.local.get(['apiBase']);
  const origin = apiBase ? apiBase.replace(/\/api$/, '') : 'http://localhost:3000';
  window.location.href = origin;
});
