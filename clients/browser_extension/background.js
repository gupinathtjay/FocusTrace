const DISTRACTING_CATEGORIES = new Set(['social_media', 'entertainment']);

const SOCIAL_DOMAINS = [
  'facebook.com',
  'fb.com',
  'instagram.com',
  'tiktok.com',
  'twitter.com',
  'x.com',
  'reddit.com',
  'threads.net',
  'discord.com',
];

const ENTERTAINMENT_DOMAINS = [
  'youtube.com',
  'youtu.be',
  'netflix.com',
  'twitch.tv',
  'spotify.com',
  '9gag.com',
  'crunchyroll.com',
];

const PRODUCTIVE_DOMAINS = [
  'github.com',
  'gitlab.com',
  'stackoverflow.com',
  'docs.python.org',
  'developer.mozilla.org',
  'leetcode.com',
  'coursera.org',
  'arxiv.org',
  'scholar.google.com',
];

const PRODUCTIVITY_DOMAINS = [
  'notion.so',
  'docs.google.com',
  'drive.google.com',
  'figma.com',
  'chatgpt.com',
  'gemini.google.com',
  'claude.ai',
];

let activeDomain = null;
let activeStartedAt = Date.now();
let isBrowserFocused = true;
let isSystemActive = true;

function extractDomain(rawUrl) {
  if (!rawUrl || !rawUrl.startsWith('http')) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      // Skip FocusTrace app itself unless explicitly testing
      return null;
    }
    return parsed.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

function classifyDomain(domain) {
  if (!domain) return 'other';
  if (PRODUCTIVE_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return 'productive';
  if (SOCIAL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return 'social_media';
  if (ENTERTAINMENT_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return 'entertainment';
  if (PRODUCTIVITY_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return 'productivity';
  return 'other';
}

async function getState() {
  return chrome.storage.local.get([
    'apiBase',
    'authToken',
    'deviceId',
    'trackingPaused',
    'pendingVisits',
    'cachedLimits',
    'todayLocalUsageSec',
  ]);
}

async function queueWebsiteVisit(domain, durationSec) {
  if (!domain || durationSec < 3) return;
  const state = await getState();
  if (state.trackingPaused) return;

  const visit = {
    domain,
    durationSec: Math.min(43200, Math.round(durationSec)),
    visitCount: 1,
    trackingSource: 'CHROME_EXTENSION',
    confidence: 'MEASURED',
    deviceId: state.deviceId || undefined,
    visitedAt: new Date().toISOString(),
    dedupKey: `ext-${domain}-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  };

  const pending = Array.isArray(state.pendingVisits) ? state.pendingVisits : [];
  pending.push(visit);

  const todayMap = state.todayLocalUsageSec || {};
  todayMap[domain] = (todayMap[domain] || 0) + visit.durationSec;

  await chrome.storage.local.set({
    pendingVisits: pending.slice(-200),
    todayLocalUsageSec: todayMap,
  });

  if (pending.length >= 1) {
    await syncPendingVisits();
  }
}

async function syncPendingVisits() {
  const { apiBase, authToken, pendingVisits } = await getState();
  if (!apiBase || !authToken || !Array.isArray(pendingVisits) || pendingVisits.length === 0) {
    return;
  }

  try {
    const res = await fetch(`${apiBase}/websites/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ visits: pendingVisits }),
    });

    if (res.ok) {
      const data = await res.json();
      await chrome.storage.local.set({
        pendingVisits: [],
        lastSyncAt: new Date().toISOString(),
        exceededLimits: data.exceededLimits || [],
      });
    }
  } catch {
    // Offline — keep visits in pendingVisits queue for next alarm/retry
  }
}

async function refreshLimitsFromServer() {
  const { apiBase, authToken } = await getState();
  if (!apiBase || !authToken) return;
  try {
    const res = await fetch(`${apiBase}/website-limits`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      const data = await res.json();
      await chrome.storage.local.set({ cachedLimits: data.limits || [] });
    }
  } catch {
    // Ignore transient network errors
  }
}

async function enforceLimitsAndIntervene(tabId, domain) {
  const state = await getState();
  if (state.trackingPaused || !state.apiBase || !state.authToken) return;

  const limits = Array.isArray(state.cachedLimits) ? state.cachedLimits : [];
  const matched = limits.find(
    (l) => l.enabled && (l.domain === domain || domain.endsWith(`.${l.domain}`))
  );

  if (matched) {
    const localExtraMin = Math.round(((state.todayLocalUsageSec || {})[domain] || 0) / 60);
    const usedMin = Math.max(matched.usedTodayMin || 0, localExtraMin);
    if (usedMin >= matched.dailyLimitMin && matched.strictBlock) {
      const blockUrl = chrome.runtime.getURL(
        `blocked.html?domain=${encodeURIComponent(domain)}&used=${usedMin}&limit=${matched.dailyLimitMin}`
      );
      chrome.tabs.update(tabId, { url: blockUrl }).catch(() => {});
      return;
    }
  }

  const category = classifyDomain(domain);
  if (!DISTRACTING_CATEGORIES.has(category) && !matched) return;

  try {
    const res = await fetch(`${state.apiBase}/interventions/attempt`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.authToken}`,
      },
      body: JSON.stringify({
        appName: domain,
        sourcePlatform: 'EXTENSION',
        deviceId: state.deviceId || undefined,
        launchSignature: `ext-${domain}-${Math.floor(Date.now() / 15000)}`,
      }),
    });

    if (!res.ok) return;
    const data = await res.json();

    if (data.blocked) {
      const blockUrl = chrome.runtime.getURL(
        `blocked.html?domain=${encodeURIComponent(domain)}&reason=${encodeURIComponent(data.reason || 'BLOCKED')}`
      );
      chrome.tabs.update(tabId, { url: blockUrl }).catch(() => {});
      return;
    }

    if (data.intervene) {
      await chrome.storage.local.set({ lastIntervention: data });
      chrome.notifications.create({
        type: 'basic',
        iconUrl:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        title: `FocusTrace (${data.interventionMode || 'FOCUS'}): ${data.metrics?.pendingTasks ?? 0} Pending Tasks`,
        message: data.recommendedTask
          ? `Next priority: ${data.recommendedTask.title} (${data.recommendedTask.remainingMinutes}m)`
          : data.quote?.text || 'Stay aligned with your daily FocusTrace schedule.',
      });
    }
  } catch {
    // Ignore network outages cleanly
  }
}

async function handleActiveTabSwitch(tab) {
  const now = Date.now();
  if (activeDomain && isBrowserFocused && isSystemActive) {
    const elapsed = Math.round((now - activeStartedAt) / 1000);
    await queueWebsiteVisit(activeDomain, elapsed);
  }

  // Strictly exclude incognito/private tabs from any capture
  if (!tab || tab.incognito) {
    activeDomain = null;
    activeStartedAt = now;
    return;
  }

  const nextDomain = extractDomain(tab.url);
  activeDomain = nextDomain;
  activeStartedAt = now;

  if (nextDomain && tab.id !== undefined) {
    await enforceLimitsAndIntervene(tab.id, nextDomain);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('focustraceFlush', { periodInMinutes: 0.5 });
  chrome.alarms.create('focustraceLimitsRefresh', { periodInMinutes: 2 });
  chrome.idle.setDetectionInterval(60);
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'focustraceFlush') {
    const now = Date.now();
    if (activeDomain && isBrowserFocused && isSystemActive) {
      const elapsed = Math.round((now - activeStartedAt) / 1000);
      if (elapsed >= 5) {
        activeStartedAt = now;
        await queueWebsiteVisit(activeDomain, elapsed);
      }
    } else {
      await syncPendingVisits();
    }
  } else if (alarm.name === 'focustraceLimitsRefresh') {
    await refreshLimitsFromServer();
  }
});

chrome.tabs.onActivated.addListener(async (info) => {
  const tab = await chrome.tabs.get(info.tabId).catch(() => null);
  await handleActiveTabSwitch(tab);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.url && tab.active) {
    await handleActiveTabSwitch(tab);
  }
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  const now = Date.now();
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    if (activeDomain && isBrowserFocused && isSystemActive) {
      await queueWebsiteVisit(activeDomain, Math.round((now - activeStartedAt) / 1000));
    }
    isBrowserFocused = false;
    activeStartedAt = now;
  } else {
    isBrowserFocused = true;
    activeStartedAt = now;
    const [tab] = await chrome.tabs.query({ active: true, windowId }).catch(() => []);
    if (tab) await handleActiveTabSwitch(tab);
  }
});

chrome.idle.onStateChanged.addListener(async (newState) => {
  const now = Date.now();
  if (newState !== 'active') {
    if (activeDomain && isBrowserFocused && isSystemActive) {
      await queueWebsiteVisit(activeDomain, Math.round((now - activeStartedAt) / 1000));
    }
    isSystemActive = false;
    activeStartedAt = now;
  } else {
    isSystemActive = true;
    activeStartedAt = now;
  }
});
