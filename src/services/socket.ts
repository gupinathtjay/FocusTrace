import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;

export function connectFocusTraceSocket(
  token: string,
  deviceId: string | undefined,
  onStatusChange: (status: 'connected' | 'reconnecting' | 'disconnected', latencyMs?: number) => void,
  onEvent: (eventName: string, payload: unknown) => void
): Socket {
  if (socket) {
    socket.disconnect();
    socket = null;
  }

  socket = io({
    path: '/socket.io',
    auth: { token, deviceId },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
  });

  const measurePing = () => {
    if (!socket || !socket.connected) return;
    const t0 = performance.now();
    socket.emit('sync:ping', () => {
      const rtt = Math.max(1, Math.round(performance.now() - t0));
      onStatusChange('connected', rtt);
    });
  };

  socket.on('connect', () => {
    onStatusChange('connected');
    measurePing();
  });

  socket.on('reconnect_attempt', () => {
    onStatusChange('reconnecting');
  });

  socket.on('disconnect', () => {
    onStatusChange('disconnected');
  });

  const trackedEvents = [
    'device:connected',
    'device:disconnected',
    'task:created',
    'task:updated',
    'task:completed',
    'task:deleted',
    'activity:updated',
    'routine:updated',
    'schedule:updated',
    'discipline:updated',
    'notification:created',
    'intervention:triggered',
    'focus:updated',
    'settings:updated',
    'context:updated',
    'sync:completed',
  ];

  for (const ev of trackedEvents) {
    socket.on(ev, (payload) => {
      onEvent(ev, payload);
    });
  }

  return socket;
}

export function disconnectFocusTraceSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function emitNavigationContext(activeTab: string, selectedTaskId?: string | null) {
  if (socket?.connected) {
    socket.emit('context:navigate', { activeTab, selectedTaskId });
  }
}
