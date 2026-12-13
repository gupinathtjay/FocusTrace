// In-memory auth token store (never persisted in localStorage/sessionStorage per security guidelines)
let activeBearerToken: string | null = null;

interface QueuedMutation {
  id: string;
  path: string;
  method: string;
  body?: unknown;
  createdAt: number;
}

const offlineMutationQueue: QueuedMutation[] = [];

export function setAuthToken(token: string | null) {
  activeBearerToken = token;
}

export function getAuthToken(): string | null {
  return activeBearerToken;
}

export function getPendingOfflineQueueCount(): number {
  return offlineMutationQueue.length;
}

export async function flushOfflineMutations(): Promise<number> {
  if (!activeBearerToken || offlineMutationQueue.length === 0) return 0;
  let flushed = 0;
  while (offlineMutationQueue.length > 0) {
    const next = offlineMutationQueue[0];
    try {
      await apiRequest(next.path, {
        method: next.method,
        body: next.body,
        skipOfflineQueue: true,
      });
      offlineMutationQueue.shift();
      flushed += 1;
    } catch {
      break;
    }
  }
  return flushed;
}

export async function apiRequest<T = unknown>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    tokenOverride?: string;
    skipOfflineQueue?: boolean;
  } = {}
): Promise<T> {
  const token = options.tokenOverride ?? activeBearerToken;
  const method = options.method || 'GET';

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const res = await fetch(path, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        typeof data?.error === 'string'
          ? data.error
          : data?.message || `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data as T;
  } catch (err) {
    // Queue idempotent write mutations if network is offline
    if (
      !options.skipOfflineQueue &&
      method !== 'GET' &&
      typeof navigator !== 'undefined' &&
      !navigator.onLine
    ) {
      offlineMutationQueue.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        path,
        method,
        body: options.body,
        createdAt: Date.now(),
      });
    }
    throw err;
  }
}
