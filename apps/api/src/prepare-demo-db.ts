import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { Client, Pool } from 'pg';
import { checkDemoAccounts, resetDemoAccountPasswords, seedDemoAccounts } from './demo-data.js';

const demoDatabase = 'groupware_demo';
const managedTables = new Set([
  'pgmigrations', 'departments', 'employees', 'groupware_sessions',
  'approval_documents', 'approval_events', 'purchase_requests', 'purchase_fulfillments',
  'leave_requests', 'leave_balances', 'leave_ledger', 'notices',
]);

export function parseNeonDemoUrl(input: string | undefined): string {
  const address = (input ?? '').trim()
    .replace(/^psql[ \t]+/, '')
    .replace(/^(['"])(\S+)\1$/, '$2');
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new Error('유효한 Neon PostgreSQL 연결 주소를 입력해 주세요.');
  }

  if (!['postgresql:', 'postgres:'].includes(url.protocol) || url.hash) {
    throw new Error('postgresql://로 시작하는 Neon 연결 주소를 복사해 주세요.');
  }
  if (!/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(url.hostname)) {
    throw new Error('Neon 콘솔의 Connect에서 발급한 Neon 호스트의 연결 주소를 사용해 주세요.');
  }
  if (url.hostname.split('.')[0]?.endsWith('-pooler')) {
    throw new Error('Neon Connect에서 Connection pooling을 끈 직접 연결 주소를 복사해 주세요.');
  }
  if (url.pathname !== `/${demoDatabase}`) {
    throw new Error('Neon Connect의 Database 목록에서 groupware_demo를 선택한 뒤 주소를 다시 복사해 주세요.');
  }
  if (!url.username || !url.password) {
    throw new Error('Neon Connect에서 사용자와 DB 비밀번호가 포함된 연결 주소를 복사해 주세요.');
  }

  // Neon adds TLS parameters to copied URLs. Ignore client overrides and require certificate and host verification.
  url.search = '?sslmode=verify-full';
  return url.toString();
}

export async function prepareDemoDatabase(
  connectionString: string, password: string, { resetPassword = false } = {},
) {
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
    if (resetPassword) {
      if (!tables.has('employees')) throw new Error('먼저 데모 DB를 초기화해 주세요.');
      await resetDemoAccountPasswords(pool, password);
      return { applied: 0, seeded: false };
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
