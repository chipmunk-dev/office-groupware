import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/accounts/password.js';
import { createSessionStore } from '../../src/accounts/session.js';
import type { LeaveAction } from '@groupware/contracts';

const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString) throw new Error('TEST_DATABASE_URL is required.');
const schema = `test_leave_${randomBytes(10).toString('hex')}`;
const admin = new Pool({ connectionString, options: `-c search_path=${schema}` });
const pool = new Pool({ connectionString, options: `-c search_path=${schema}`, application_name: schema });
const store = createSessionStore(pool);
const app = createApp(pool, fileURLToPath(new URL('../../../web/dist/', import.meta.url)), {
  localHttp: true, sessionSecret: 'leave-integration-only-fixed-session-secret', sessionStore: store,
});
const password = 'leave-integration-password';
let schemaCreated = false;

beforeAll(async () => {
  await admin.query(`CREATE SCHEMA ${schema}`);
  schemaCreated = true;
  await runner({
    databaseUrl: connectionString, schema, migrationsTable: 'pgmigrations',
    dir: fileURLToPath(new URL('../../../../db/migrations/', import.meta.url)),
    direction: 'up', advisoryLockMode: 'wait', log: () => {},
  });
  const hash = await hashPassword(password);
  await pool.query("INSERT INTO departments(name) VALUES ('영업'), ('개발')");
  await pool.query(`
    INSERT INTO employees (department_id, email, name, role, password_hash)
    SELECT d.id, email, employee_name, role, $1
    FROM (VALUES
      ('영업', 'alice@example.test', '직원 알리스', 'employee'),
      ('영업', 'bob@example.test', '직원 밥', 'employee'),
      ('영업', 'charlie@example.test', '직원 찰리', 'employee'),
      ('영업', 'manager@example.test', '영업 팀장', 'manager'),
      ('영업', 'operator@example.test', '운영 담당', 'operator'),
      ('개발', 'outside@example.test', '개발 팀장', 'manager')
    ) AS fixture(department_name, email, employee_name, role) JOIN departments d ON d.name = department_name
  `, [hash]);
}, 15000);

afterAll(async () => {
  await store.close();
  await pool.end();
  try {
    if (schemaCreated) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
  } finally {
    await admin.end();
  }
});

async function login(name: string) {
  const agent = request.agent(app);
  const bootstrap = await agent.get('/api/auth/session').expect(200);
  const loggedIn = await agent.post('/api/auth/login').set('X-CSRF-Token', bootstrap.body.csrfToken as string)
    .send({ email: `${name}@example.test`, password }).expect(200);
  const token = loggedIn.body.csrfToken as string;
  return {
    agent, token, id: loggedIn.body.user.id as number, departmentId: loggedIn.body.user.departmentId as number,
    act: (id: number, body: LeaveAction) => agent.post(`/api/leave/${id}/actions`).set('X-CSRF-Token', token).send(body),
    grant: (employeeId: number, days: number) => agent.post('/api/leave/grants').set('X-CSRF-Token', token).send({ employeeId, days }),
  };
}

async function submit(author: Awaited<ReturnType<typeof login>>, startsOn: string, endsOn: string) {
  const created = await author.agent.post('/api/leave').set('X-CSRF-Token', author.token)
    .send({ startsOn, endsOn, reason: '개인 사유' }).expect(201);
  const id = created.body.id as number;
  await author.act(id, { action: 'submit', version: 1 }).expect(200);
  return id;
}

async function simultaneousApprovals(
  lockSql: string, parameter: number, blockedQuery: string,
  first: PromiseLike<request.Response>, second: PromiseLike<request.Response>,
) {
  const blocker = await admin.connect();
  let attempts: Promise<request.Response[]> | undefined;
  try {
    await blocker.query('BEGIN');
    await blocker.query(lockSql, [parameter]);
    attempts = Promise.all([first, second]);

    await expect.poll(async () => {
      const result = await admin.query<{ pid: number }>(
        `SELECT pid FROM pg_stat_activity WHERE application_name = $1
         AND wait_event_type = 'Lock' AND query LIKE $2`, [schema, blockedQuery],
      );
      return new Set(result.rows.map(({ pid }) => pid)).size;
    }, { timeout: 4000, interval: 25 }).toBe(2);
  } finally {
    try {
      await blocker.query('COMMIT');
      if (attempts) await attempts;
    } finally {
      blocker.release();
    }
  }

  if (!attempts) throw new Error('Approval attempts were not started.');
  return attempts;
}

const twoDays = ['2099-03-05', '2099-03-06'] as const;
const otherDays = ['2099-03-12', '2099-03-13'] as const;

test('독립 연결 두 개가 동일 문서를 동시에 승인해도 한 번만 차감하고 취소 시 한 번만 복구한다', async () => {
  const [author, manager, operator] = await Promise.all([login('alice'), login('manager'), login('operator')]);
  await author.grant(author.id, 5).expect(403);
  await operator.grant(author.id, 5).expect(201);
  const id = await submit(author, ...twoDays);
  await manager.agent.get('/api/work').expect(200).expect((result) => expect(result.body.pendingApprovals).toBeGreaterThan(0));
  const [first, second] = await simultaneousApprovals(
    'SELECT id FROM approval_documents WHERE id = $1 FOR UPDATE', id,
    'SELECT d.id FROM approval_documents d WHERE%FOR UPDATE%',
    manager.act(id, { action: 'approve', version: 2 }), manager.act(id, { action: 'approve', version: 2 }),
  );
  expect([first?.status, second?.status].sort()).toEqual([200, 409]);
  const debits = await pool.query("SELECT delta FROM leave_ledger WHERE document_id = $1 AND kind = 'approve'", [id]);
  expect(debits.rows).toEqual([{ delta: -2 }]);
  await author.agent.get('/api/work').expect(200).expect((result) => expect(result.body).toMatchObject({ leaveDays: 3, pendingApprovals: null }));
  await author.agent.get('/api/leave/calendar?month=2099-03').expect(200).expect((result) => {
    expect(result.body.events).toEqual([expect.objectContaining({ id, employeeName: '직원 알리스' })]);
    expect(result.body.events[0]).not.toHaveProperty('reason');
  });
  await manager.act(id, { action: 'cancel', version: 3 }).expect(403);
  const cancellations = await Promise.all([
    operator.act(id, { action: 'cancel', version: 3 }), operator.act(id, { action: 'cancel', version: 3 }),
  ]);
  expect(cancellations.map((result) => result.status).sort()).toEqual([200, 409]);
  await operator.act(id, { action: 'cancel', version: 4 }).expect(409);
  await author.agent.get('/api/work').expect(200).expect((result) => expect(result.body.leaveDays).toBe(5));
  await author.agent.get('/api/leave/calendar?month=2099-03').expect(200).expect((result) => expect(result.body.events).toEqual([]));
  const history = await author.agent.get(`/api/leave/${id}`).expect(200);
  expect(history.body.request.history.map((event: { action: string }) => event.action)).toEqual(['create', 'submit', 'approve', 'cancel']);
}, 15000);

test('독립 연결에서 서로 다른 문서가 같은 직원의 잔액을 경쟁하면 한 문서만 승인된다', async () => {
  const [author, manager, operator] = await Promise.all([login('bob'), login('manager'), login('operator')]);
  await operator.grant(author.id, 3).expect(201);
  const first = await submit(author, ...twoDays);
  const second = await submit(author, ...otherDays);
  const results = await simultaneousApprovals(
    'SELECT days FROM leave_balances WHERE employee_id = $1 FOR UPDATE', author.id,
    'SELECT days FROM leave_balances WHERE employee_id = $1 FOR UPDATE%',
    manager.act(first, { action: 'approve', version: 2 }), manager.act(second, { action: 'approve', version: 2 }),
  );
  expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
  expect(results.find((result) => result.status === 409)?.body.error.code).toBe('INSUFFICIENT_LEAVE');
  const states = await pool.query('SELECT status, version FROM approval_documents WHERE id = ANY($1) ORDER BY status', [[first, second]]);
  expect(states.rows).toEqual([{ status: 'approved', version: 3 }, { status: 'pending', version: 2 }]);
  await author.agent.get('/api/work').expect(200).expect((result) => expect(result.body.leaveDays).toBe(1));
}, 15000);

test('승인된 휴가와 겹치는 기간을 다시 승인하지 않고 다른 부서의 결재와 일정 접근을 제한한다', async () => {
  const [author, manager, outside, operator] = await Promise.all([
    login('charlie'), login('manager'), login('outside'), login('operator'),
  ]);
  await operator.grant(author.id, 10).expect(201);
  const first = await submit(author, ...twoDays);
  const overlap = await submit(author, '2099-03-06', '2099-03-10');
  await outside.act(first, { action: 'approve', version: 2 }).expect(404);
  await manager.act(first, { action: 'approve', version: 2 }).expect(200);
  await manager.act(overlap, { action: 'approve', version: 2 }).expect(409)
    .expect((result) => expect(result.body.error.code).toBe('LEAVE_OVERLAP'));
  await outside.agent.get('/api/leave/calendar?month=2099-03').expect(200).expect((result) => expect(result.body.events).toEqual([]));
  const calendar = await manager.agent.get('/api/leave/calendar?month=2099-03').expect(200);
  expect(calendar.body.events).toEqual(expect.arrayContaining([expect.objectContaining({ id: first })]));

  // Advance the fixture's start date into the past to exercise the cancellation deadline.
  await pool.query("UPDATE leave_requests SET starts_on = '2000-01-03', ends_on = '2000-01-04' WHERE document_id = $1", [first]);
  await operator.act(first, { action: 'cancel', version: 3 }).expect(409)
    .expect((result) => expect(result.body.error.code).toBe('LEAVE_ALREADY_STARTED'));
  const balance = await pool.query('SELECT days FROM leave_balances WHERE employee_id = $1', [author.id]);
  expect(balance.rows).toEqual([{ days: 8 }]);
}, 15000);

test('전사 공지는 양쪽 부서에 보이고 부서 공지는 대상 부서에만 보인다', async () => {
  const [operator, employee, outside] = await Promise.all([login('operator'), login('alice'), login('outside')]);
  const post = (title: string, departmentId: number | null) => operator.agent.post('/api/notices')
    .set('X-CSRF-Token', operator.token).send({ title, body: '본문', departmentId });
  await request(app).get('/api/notices').expect(401);
  await employee.agent.post('/api/notices').set('X-CSRF-Token', employee.token)
    .send({ title: '권한 없음', body: '본문', departmentId: null }).expect(403);
  await post('전사 공지', null).expect(201);
  await post('영업 공지', employee.departmentId).expect(201);
  const result = await employee.agent.get('/api/notices').expect(200);
  expect(result.body.notices.map((notice: { title: string }) => notice.title)).toEqual(['영업 공지', '전사 공지']);
  const other = await outside.agent.get('/api/notices').expect(200);
  expect(other.body.notices.map((notice: { title: string }) => notice.title)).toEqual(['전사 공지']);
});
