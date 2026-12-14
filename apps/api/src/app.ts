import express from 'express';
import type { Request, Response } from 'express';
import helmet from 'helmet';
import type { Pool } from 'pg';
import { extname, join } from 'node:path';

export function createApp(pool: Pool, webDist: string, localHttp = false) {
  const app = express();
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
  app.use('/api', (_request, response) => {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'API 경로를 찾을 수 없습니다.' } });
  });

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
