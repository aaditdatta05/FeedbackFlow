import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { createAdminRouter } from './admin/router.js';
import { createAuthRouter } from './auth/router.js';
import { createSessions } from './auth/session.js';
import type { AppConfig } from './config.js';
import { createCommentsRouter } from './feedback/comments.js';
import { createFeedbackRouter } from './feedback/router.js';
import { listRoadmap } from './feedback/roadmap.js';
import { handleError, HttpError } from './http/errors.js';

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

export function createApp(config: AppConfig) {
  const app = express();
  const api = express.Router();

  app.disable('x-powered-by');
  app.use(helmet());
  api.use(cors({ origin: config.appOrigin, credentials: true }));
  api.use((request, _response, next) => {
    if (!safeMethods.has(request.method) && request.get('origin') !== config.appOrigin) {
      throw new HttpError(403, 'ORIGIN_DENIED', 'Request origin is not allowed.');
    }
    next();
  });
  api.use(express.json({ limit: '16kb' }));
  api.use(cookieParser());

  api.get('/health', async (_request, response) => {
    response.set('Cache-Control', 'no-store');

    try {
      const database = mongoose.connection.db;
      if (mongoose.connection.readyState !== 1 || !database) {
        throw new Error('MongoDB is disconnected');
      }

      await database.command({ ping: 1 }, { timeoutMS: 2000 });
      response.json({ success: true, data: { database: 'connected' } });
    } catch {
      response.status(503).json({
        success: false,
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Database is unavailable.',
        },
      });
    }
  });

  const sessions = createSessions(config);
  api.use('/auth', createAuthRouter(sessions));
  api.get('/roadmap', async (_request, response) => {
    response.set('Cache-Control', 'no-store');
    response.json({ success: true, data: await listRoadmap() });
  });
  api.use('/admin', createAdminRouter(sessions));
  api.use('/feedback', createFeedbackRouter(sessions));
  api.use(createCommentsRouter(sessions));
  app.use('/api/v1', api);
  app.use(() => {
    throw new HttpError(404, 'NOT_FOUND', 'Route was not found.');
  });
  app.use(handleError);

  return app;
}
