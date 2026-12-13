import type { Server as HttpServer } from 'http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { verifyBearerToken, upsertUserFromVerifiedIdentity } from './auth';
import { prisma } from './db';

let ioInstance: SocketIOServer | null = null;

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export async function emitUserSyncEvent(params: {
  userId: string;
  eventType: string;
  entityType: string;
  entityId?: string | null;
  deviceId?: string | null;
  payload: Record<string, unknown>;
}) {
  try {
    await prisma.syncEvent.create({
      data: {
        userId: params.userId,
        deviceId: params.deviceId ?? null,
        eventType: params.eventType,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        payloadJson: JSON.stringify(params.payload),
      },
    });
  } catch {
    // Non-blocking audit log
  }

  if (ioInstance) {
    ioInstance.to(`user:${params.userId}`).emit(params.eventType, {
      ...params.payload,
      _sync: {
        eventType: params.eventType,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        timestamp: new Date().toISOString(),
      },
    });
    ioInstance.to(`user:${params.userId}`).emit('sync:completed', {
      eventType: params.eventType,
      entityType: params.entityType,
      timestamp: new Date().toISOString(),
    });
  }
}

export function attachSocketIO(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: {
      origin: true,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket: Socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        (socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '');

      if (!token) {
        return next(new Error('Unauthorized: missing token'));
      }
      const identity = await verifyBearerToken(token);
      if (!identity) {
        return next(new Error('Unauthorized: invalid token'));
      }
      const user = await upsertUserFromVerifiedIdentity(identity);
      if (user.status === 'SUSPENDED') {
        return next(new Error('Account suspended'));
      }
      socket.data.userId = user.id;
      socket.data.email = user.email;
      socket.data.deviceId = socket.handshake.auth?.deviceId as string | undefined;
      next();
    } catch (err) {
      next(err instanceof Error ? err : new Error('Authentication failed'));
    }
  });

  io.on('connection', async (socket: Socket) => {
    const userId = socket.data.userId as string;
    const deviceId = socket.data.deviceId as string | undefined;

    await socket.join(`user:${userId}`);

    let sessionRecordId: string | null = null;
    if (deviceId) {
      const device = await prisma.device.findFirst({
        where: { id: deviceId, userId },
      });
      if (device) {
        await prisma.device.update({
          where: { id: device.id },
          data: { status: 'CONNECTED', lastSyncAt: new Date() },
        });
        const session = await prisma.deviceSession.create({
          data: {
            userId,
            deviceId: device.id,
            socketId: socket.id,
            active: true,
          },
        });
        sessionRecordId = session.id;
        io.to(`user:${userId}`).emit('device:connected', {
          deviceId: device.id,
          name: device.name,
          deviceType: device.deviceType,
          timestamp: new Date().toISOString(),
        });
      }
    }

    socket.on('sync:ping', (cb?: (ack: { ok: boolean; serverTime: string }) => void) => {
      if (typeof cb === 'function') {
        cb({ ok: true, serverTime: new Date().toISOString() });
      }
    });

    // Synchronized navigation context across user's own devices
    socket.on('context:navigate', async (data: { activeTab?: string; selectedTaskId?: string | null }) => {
      if (!data || typeof data.activeTab !== 'string') return;
      await prisma.userSettings.updateMany({
        where: { userId },
        data: {
          activeDashboardTab: data.activeTab.slice(0, 64),
          ...(data.selectedTaskId !== undefined ? { selectedTaskId: data.selectedTaskId } : {}),
        },
      });
      socket.to(`user:${userId}`).emit('context:updated', {
        activeTab: data.activeTab,
        selectedTaskId: data.selectedTaskId ?? null,
      });
    });

    socket.on('disconnect', async () => {
      if (sessionRecordId) {
        await prisma.deviceSession
          .update({
            where: { id: sessionRecordId },
            data: { active: false, endedAt: new Date() },
          })
          .catch(() => {});
      }
      if (deviceId) {
        const remaining = await prisma.deviceSession.count({
          where: { deviceId, active: true },
        });
        if (remaining === 0) {
          await prisma.device
            .updateMany({
              where: { id: deviceId, userId },
              data: { status: 'DISCONNECTED', lastSyncAt: new Date() },
            })
            .catch(() => {});
          io.to(`user:${userId}`).emit('device:disconnected', {
            deviceId,
            timestamp: new Date().toISOString(),
          });
        }
      }
    });
  });

  ioInstance = io;
  return io;
}
