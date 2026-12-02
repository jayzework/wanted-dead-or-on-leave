import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { UPLOAD_DIR } from './middleware/upload.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { postersRouter } from './routes/posters.js';
import { sightingsRouter } from './routes/sightings.js';
import { investigationsRouter } from './routes/investigations.js';
import { leaderboardRouter } from './routes/leaderboard.js';
import { dashboardRouter } from './routes/dashboard.js';
import { activityRouter } from './routes/activity.js';

export function createApp() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  // A general ceiling on API traffic; auth has its own stricter limiter.
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-7', legacyHeaders: false }));

  // Uploaded images: only for signed-in, active users (same-origin <img> requests carry
  // the session cookie). Served with a locked-down content type and no sniffing, and
  // never stored by shared caches.
  app.use(
    '/uploads',
    requireAuth,
    express.static(UPLOAD_DIR, {
      fallthrough: false,
      index: false,
      dotfiles: 'deny',
      cacheControl: false,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'");
      },
    }),
  );

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);

  // Everything below requires a valid session.
  app.use('/api', requireAuth);
  app.use('/api/users', usersRouter);
  app.use('/api/posters', postersRouter);
  app.use('/api/sightings', sightingsRouter);
  app.use('/api/investigations', investigationsRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/activity', activityRouter);
  app.use('/api', leaderboardRouter);

  // In production, serve the built React app from the same origin.
  const clientDist = path.resolve(process.cwd(), '../client/dist');
  if (config.isProd && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^\/(?!api|uploads).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}
