import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { Client, Pool } from 'pg';
import { checkDemoAccounts, seedDemoAccounts } from './demo-data.js';

const demoDatabase = 'groupware_demo';
const managedTables = new Set([
  'pgmigrations', 'departments', 'employees', 'groupware_sessions',
  'approval_documents', 'approval_events', 'purchase_requests', 'purchase_fulfillments',
  'leave_requests', 'leave_balances', 'leave_ledger', 'notices',
]);

export function parseNeonDemoUrl(input: string | undefined): string {
  let url: URL;
  try {
    url = new URL(input ?? '');
  } catch {
    throw new Error('유효한 Neon PostgreSQL 연결 주소를 입력해 주세요.');
  }

  const directHost = /^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(url.hostname)
    && !url.hostname.split('.')[0]?.endsWith('-pooler');
  if (!['postgresql:', 'postgres:'].includes(url.protocol) || !directHost ||
      !url.username || !url.password || url.pathname !== `/${demoDatabase}` || url.hash) {
    throw new Error('groupware_demo를 선택한 Neon 직접 연결 주소를 사용해 주세요. Connection pooling은 꺼야 합니다.');
  }

  // Neon adds TLS parameters to copied URLs. Ignore client overrides and require certificate and host verification.
  url.search = '?sslmode=verify-full';
  return url.toString();
}

export async function prepareDemoDatabase(connectionString: string, password: string) {
  const client = new Client({ connectionString, connectionTimeoutMillis: 10_000 });
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 10_000 });
  try {
    await client.connect();
    const db = await client.query<{ name: string }>('SELECT current_database() AS name');
    if (db.rows[0]?.name !== demoDatabase) {
      throw new Error('대상 DB는 전용 groupware_demo여야 합니다.');
    }

    // Cover the preflight, migration and seeding under one lock on this direct connection.
    await client.query('SELECT pg_advisory_lock(1742, 5)');
    const result = await client.query<{ name: string }>(
      "SELECT tablename AS name FROM pg_catalog.pg_tables WHERE schemaname = 'public'",
    );
    const tables = new Set(result.rows.map(({ name }) => name));
    if ([...tables].some((name) => !managedTables.has(name)) || (tables.size && !tables.has('pgmigrations'))) {
      throw new Error('기존 데이터가 있는 DB입니다. 비어 있는 데모 전용 DB를 선택해 주세요.');
    }
    if (tables.has('employees')) await checkDemoAccounts(client);

    const applied = await runner({
      dbClient: client,
      dir: fileURLToPath(new URL('../../../db/migrations/', import.meta.url)),
      direction: 'up', schema: 'public', migrationsTable: 'pgmigrations',
      checkOrder: true, advisoryLockMode: 'wait', log: () => {},
    });
    const seeded = await seedDemoAccounts(pool, password);
    return { applied: applied.length, seeded };
  } finally {
    await Promise.all([pool.end(), client.end()]);
  }
}
