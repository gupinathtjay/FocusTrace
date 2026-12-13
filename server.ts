import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import { initDatabaseSeed } from './server/db';
import { attachSocketIO } from './server/sync';
import { coreRouter } from './server/routes/core';
import { aiAndAdminRouter } from './server/routes/aiAndAdmin';
import { analyticsRouter } from './server/routes/analytics';

export async function createFocusTraceApp(options?: { skipVite?: boolean }) {
  await initDatabaseSeed();

  const app = express();
  const httpServer = http.createServer(app);

  // Trust proxy in hosted environments for accurate rate-limiting & IP headers
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false, // Allow Vite dev inline scripts & Firebase Auth popup frames
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', apiLimiter);

  // Health probe
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'focustrace-backend', timestamp: new Date().toISOString() });
  });

  // Domain API routers
  app.use('/api', coreRouter);
  app.use('/api', aiAndAdminRouter);
  app.use('/api', analyticsRouter);

  // Attach authenticated Socket.IO cross-device sync engine
  const io = attachSocketIO(httpServer);

  // Serve Vite dev middlewares in dev, or built dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');
  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;

  if (!options?.skipVite) {
    if (!isProd || !fs.existsSync(distPath)) {
      viteServer = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR !== 'true' ? { server: httpServer } : false,
        },
        appType: 'spa',
      });
      app.use(viteServer.middlewares);
    } else {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const close = async () => {
    if (viteServer) {
      await viteServer.close();
    }
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
    if (httpServer.listening) {
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }
  };

  return { app, httpServer, io, close };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const isProd = process.env.NODE_ENV === 'production';
  const rawPort = process.env.PORT;
  const PORT = !isProd && (!rawPort || rawPort === '8080') ? 3000 : Number(rawPort || 3000);
  createFocusTraceApp()
    .then(({ httpServer }) => {
      httpServer.listen(PORT, '0.0.0.0', () => {
        console.log(`FocusTrace server listening on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start FocusTrace server:', err);
      process.exit(1);
    });
}
