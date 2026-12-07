import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { initSchema } from './server/db';
import { testPostgresConnection } from './server/postgres';
import { initRealtimeServer, sendToUser } from './server/realtime';
import { buildApiRouter, startNotificationScheduler, unlockUserAchievement } from './server/routes';

async function startServer() {
  await testPostgresConnection();

  initSchema();

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '20mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/api', buildApiRouter());

  const httpServer = http.createServer(app);
  initRealtimeServer(httpServer, {
    onVideoCallJoined: (userId) => {
      unlockUserAchievement(userId, 'first_video_call');
    },
  });

  startNotificationScheduler((userId, event, payload) => {
    sendToUser(userId, event, payload);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const publicDir = path.resolve(process.cwd(), 'public');
    app.use(express.static(publicDir));
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = isProd ? Number(process.env.PORT) || 3000 : 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`ConectaFé server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ConectaFé server:', err);
  process.exit(1);
});
