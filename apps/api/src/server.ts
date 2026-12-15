import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { createApp } from './app.js';
import { createSessionStore } from './accounts/session.js';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required.');
}

const port = Number(process.env.PORT ?? '3000');
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const pool = new Pool({
  connectionString,
  connectionTimeoutMillis: 2000,
  query_timeout: 2000,
});

pool.on('error', (error) => {
  console.error('Idle PostgreSQL client failed:', error.message);
});

const webDist = fileURLToPath(new URL('../../web/dist/', import.meta.url));
const localHttp = process.env.LOCAL_HTTP === 'true';
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || Buffer.byteLength(sessionSecret) < 32) {
  throw new Error('SESSION_SECRET must be at least 32 bytes.');
}

const sessionStore = createSessionStore(pool);
const server = createApp(pool, webDist, {
  localHttp,
  demoMode: process.env.DEMO_MODE === 'true',
  trustProxy: process.env.TRUST_PROXY === '1',
  sessionSecret,
  sessionStore,
}).listen(port, '0.0.0.0', () => {
  console.log(`Groupware is listening on port ${port}`);
});

function shutdown() {
  server.close(async (serverError) => {
    try {
      await sessionStore.close();
      await pool.end();
      if (serverError) throw serverError;
    } catch (error) {
      console.error('Graceful shutdown failed:', error);
      process.exitCode = 1;
    }
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
