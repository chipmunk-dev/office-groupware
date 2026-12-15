import express, { Router } from 'express';
import type { Request, Response } from 'express';
import type session from 'express-session';
import helmet from 'helmet';
import type { Pool } from 'pg';
import { extname, join } from 'node:path';
import { createAuthRouter } from './accounts/auth-router.js';
import { createOrganizationRouter } from './accounts/organization-router.js';
import { loadAccount, sessionMiddleware } from './accounts/session.js';
import { createPurchaseRouter } from './purchases/purchase-router.js';
import { createLeaveRouter } from './leave/leave-router.js';
import { createWorkRouter } from './work-router.js';
import { requireManagement } from './demo-mode.js';
import { apiErrorHandler } from './http-error.js';

type AppOptions = {
  localHttp?: boolean;
  demoMode?: boolean;
  trustProxy?: boolean;
  sessionSecret: string;
  sessionStore: session.Store;
};

export function createApp(pool: Pool, webDist: string, options: AppOptions) {
  const app = express();
  const { localHttp = false, demoMode = false } = options;
  if (options.trustProxy) app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        'upgrade-insecure-requests': localHttp ? null : [],
      },
    },
  }));

  async function healthCheck(_request: Request, response: Response) {
    response.set('Cache-Control', 'no-store');
    try {
      await pool.query('SELECT 1');
      response.json({ status: 'ok' });
    } catch {
      response.status(503).json({ status: 'unavailable' });
    }
  }

  app.get(['/healthz', '/api/healthz'], healthCheck);
  const api = Router();
  api.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  api.use(sessionMiddleware(options.sessionStore, options.sessionSecret, localHttp));
  api.use(loadAccount(pool));
  api.use(express.json({ limit: '16kb' }));
  api.use(createAuthRouter(pool, localHttp, demoMode));
  api.use(createWorkRouter(pool, demoMode));
  api.use('/leave', createLeaveRouter(pool, demoMode));
  api.use('/purchases', createPurchaseRouter(pool));
  api.use('/operator', requireManagement(demoMode), createOrganizationRouter(pool));
  app.use('/api', api);
  app.use('/api', (_request, response) => {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'API 경로를 찾을 수 없습니다.' } });
  });
  app.use('/api', apiErrorHandler);

  app.use(express.static(webDist, { index: false }));
  app.get('/{*path}', (request, response, next) => {
    if (extname(request.path) || !request.accepts('html')) {
      next();
      return;
    }

    response.sendFile(join(webDist, 'index.html'));
  });

  app.use((_request, response) => {
    response.status(404).type('text/plain').send('페이지를 찾을 수 없습니다.');
  });

  return app;
}
