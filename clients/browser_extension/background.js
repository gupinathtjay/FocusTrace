const DISTRACTING_DOMAINS = ['facebook.com', 'instagram.com', 'youtube.com', 'tiktok.com'];
const PRODUCTIVE_DOMAINS = ['github.com', 'docs.python.org', 'stackoverflow.com', 'developer.mozilla.org'];

let activeDomain = null;
let activeStartedAt = Date.now();

async function getConfig() {
  return chrome.storage.local.get(['apiBase', 'authToken', 'deviceId']);
}

function classifyDomain(domain) {
  if (DISTRACTING_DOMAINS.some((d) => domain.includes(d))) return 'entertainment';
  if (PRODUCTIVE_DOMAINS.some((d) => domain.includes(d))) return 'productive';
  return 'utility';
}

async function flushDuration(domain, durationSec) {
  if (!domain || durationSec < 3) return;
  const { apiBase, authToken, deviceId } = await getConfig();
  if (!apiBase || !authToken) return;

  await fetch(`${apiBase}/activity`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({
      deviceId,
      sourceType: 'WEBSITE',
      appOrDomain: domain,
      categorySlug: classifyDomain(domain),
      durationSec,
      sourceOrigin: 'EXTENSION',
    }),
  }).catch(() => {});
}

async function checkDistractionIntervention(domain) {
  const { apiBase, authToken } = await getConfig();
  if (!apiBase || !authToken) return;
  const res = await fetch(`${apiBase}/interventions/attempt`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({
      appName: domain,
      sourcePlatform: 'EXTENSION',
      launchSignature: `ext-${domain}-${Math.floor(Date.now() / 15000)}`,
    }),
  }).catch(() => null);

  if (!res || !res.ok) return;
  const data = await res.json();
  if (data.intervene) {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      title: `FocusTrace: ${data.metrics?.pendingTasks ?? 0} Pending Tasks`,
      message: data.recommendedTask
        ? `Next priority: ${data.recommendedTask.title} (${data.recommendedTask.remainingMinutes}m)`
        : data.quote?.text || 'Return to your FocusTrace schedule.',
    });
  }
}

chrome.tabs.onActivated.addListener(async (info) => {
  const tab = await chrome.tabs.get(info.tabId).catch(() => null);
  if (!tab?.url || !tab.url.startsWith('http')) return;
  const domain = new URL(tab.url).hostname.replace(/^www\./, '');
  const now = Date.now();
  if (activeDomain && activeDomain !== domain) {
    await flushDuration(activeDomain, Math.round((now - activeStartedAt) / 1000));
  }
  activeDomain = domain;
  activeStartedAt = now;
  if (classifyDomain(domain) === 'entertainment') {
    await checkDistractionIntervention(domain);
  }
});
