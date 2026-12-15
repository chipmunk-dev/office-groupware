import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/accounts/password.js';
import { createSessionStore } from '../../src/accounts/session.js';

const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString) throw new Error('TEST_DATABASE_URL is required for real PostgreSQL tests.');

const schema = `test_accounts_${randomBytes(10).toString('hex')}`;
const admin = new Pool({ connectionString });
const pool = new Pool({ connectionString, options: `-c search_path=${schema}` });
const store = createSessionStore(pool);
const webDist = fileURLToPath(new URL('../../../web/dist/', import.meta.url));
const sessionSecret = 'integration-test-only-fixed-session-secret';
const app = createApp(pool, webDist, { localHttp: true, sessionSecret, sessionStore: store });

const fixturePassword = 'integration-test-password';
const accounts = {
  operator: 'operator@example.test',
  manager: 'manager@example.test',
  employee: 'employee@example.test',
  outside: 'outside@example.test',
};

let schemaCreated = false;
let salesId = 0;
let employeeId = 0;
let operatorId = 0;

beforeAll(async () => {
  await admin.query(`CREATE SCHEMA ${schema}`);
  schemaCreated = true;
  const migrations = {
    databaseUrl: connectionString,
    dir: fileURLToPath(new URL('../../../../db/migrations/', import.meta.url)),
    direction: 'up',
    schema,
    migrationsTable: 'pgmigrations',
    advisoryLockMode: 'wait',
    log: () => {},
  } as const;
  await runner({ ...migrations, count: 1 });

  const { rows: [sales] } = await pool.query<{ id: number }>(
    "INSERT INTO departments(name) VALUES ('영업') RETURNING id",
  );
  if (!sales) throw new Error('Test department was not inserted.');
  await runner(migrations);
  const existingDepartment = await pool.query('SELECT name FROM departments WHERE id = $1', [sales.id]);
  expect(existingDepartment.rows).toEqual([{ name: '영업' }]);

  const { rows: [other] } = await pool.query<{ id: number }>(
    "INSERT INTO departments(name) VALUES ('개발') RETURNING id",
  );
  if (!other) throw new Error('Test department was not inserted.');
  salesId = sales.id;

  const passwordHash = await hashPassword(fixturePassword);
  const { rows } = await pool.query<{ id: number; email: string }>(
    `INSERT INTO employees(email, name, department_id, role, password_hash) VALUES
      ($1, '윤운영', $5, 'operator', $7),
      ($2, '김팀장', $5, 'manager', $7),
      ($3, '신직원', $5, 'employee', $7),
      ($4, '외부부서 직원', $6, 'employee', $7)
     RETURNING id, email`,
    [accounts.operator, accounts.manager, accounts.employee, accounts.outside, sales.id, other.id, passwordHash],
  );
  const employee = rows.find((row) => row.email === accounts.employee);
  const operator = rows.find((row) => row.email === accounts.operator);
  if (!employee || !operator) throw new Error('Test employees were not inserted.');
  employeeId = employee.id;
  operatorId = operator.id;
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

function readCookie(headers: { [key: string]: unknown }) {
  const values = headers['set-cookie'];
  if (!Array.isArray(values) || typeof values[0] !== 'string') throw new Error('Session cookie missing.');
  return values[0].split(';')[0] as string;
}

async function signIn(email: string) {
  const agent = request.agent(app);
  const session = await agent.get('/api/auth/session').expect(200);
  const login = await agent.post('/api/auth/login')
    .set('X-CSRF-Token', session.body.csrfToken as string)
    .send({ email, password: fixturePassword })
    .expect(200);

  return {
    agent, token: login.body.csrfToken as string, cookie: readCookie(login.headers),
    initialToken: session.body.csrfToken as string, initialCookie: readCookie(session.headers),
  };
}

test('로그인에서 세션과 CSRF 토큰이 교체되고 로그아웃 시 저장된 세션이 폐기된다', async () => {
  const anonymous = request.agent(app);
  const session = await anonymous.get('/api/auth/session').expect('Cache-Control', 'no-store').expect(200);
  expect(session.body.user).toBeNull();
  await anonymous.post('/api/auth/login').send({ email: accounts.employee, password: fixturePassword }).expect(403);
  await anonymous.post('/api/auth/login').set('X-CSRF-Token', session.body.csrfToken as string)
    .send({ email: accounts.employee, password: 'wrong-password' }).expect(401);

  const signedIn = await signIn(accounts.employee);
  expect(signedIn.initialCookie).not.toBe(signedIn.cookie);
  expect(signedIn.initialToken).not.toBe(signedIn.token);
  await signedIn.agent.get('/api/me').expect(200);
  await request(app).get('/api/me').set('Cookie', signedIn.initialCookie).expect(401);
  await signedIn.agent.post('/api/auth/logout').set('X-CSRF-Token', signedIn.initialToken).expect(403);

  const restartedStore = createSessionStore(pool);
  try {
    const restarted = createApp(pool, webDist, { localHttp: true, sessionSecret, sessionStore: restartedStore });
    const result = await request(restarted).get('/api/me').set('Cookie', signedIn.cookie).expect(200);
    expect(result.body.user).toMatchObject({ role: 'employee', email: accounts.employee });
  } finally {
    await restartedStore.close();
  }
  await signedIn.agent.post('/api/auth/logout').set('X-CSRF-Token', signedIn.token).expect(204);
  await request(app).get('/api/me').set('Cookie', signedIn.cookie).expect(401);
});

test('데모 버튼은 비활성 가상 계정의 세션을 만들 수 없다', async () => {
  await pool.query(
    `INSERT INTO employees (email, name, department_id, role, password_hash, active)
     SELECT 'employee@portfolio.example', '데모 직원', department_id, role, password_hash, false
     FROM employees WHERE id = $1`,
    [employeeId],
  );
  const demo = createApp(pool, webDist, { localHttp: true, demoMode: true, sessionSecret, sessionStore: store });
  const agent = request.agent(demo);
  const session = await agent.get('/api/auth/session').expect(200);
  await agent.post('/api/auth/demo-login').set('X-CSRF-Token', session.body.csrfToken as string)
    .send({ account: 'employee' }).expect(403)
    .expect((response) => expect(response.body.error.code).toBe('DEMO_ACCOUNT_UNAVAILABLE'));
  await agent.get('/api/me').expect(401);
});

test('역할별 경로를 제한하고 팀장에게 자기 부서의 구성원만 반환한다', async () => {
  await request(app).get('/api/operator/employees').expect(401);
  const employee = await signIn(accounts.employee);
  await employee.agent.get('/api/me').expect(200);
  await employee.agent.get('/api/team').expect(403);
  await employee.agent.get('/api/operator/departments').expect(403);
  await employee.agent.post('/api/operator/departments').set('X-CSRF-Token', employee.token)
    .send({ name: '권한 없음' }).expect(403);

  const manager = await signIn(accounts.manager);
  const team = await manager.agent.get('/api/team').expect(200);
  expect(team.body.department).toEqual({ id: salesId, name: '영업' });
  expect(team.body.members).toEqual(expect.arrayContaining([expect.objectContaining({ name: '신직원' })]));
  expect(team.body.members).not.toEqual(expect.arrayContaining([expect.objectContaining({ name: '외부부서 직원' })]));
  await manager.agent.get('/api/operator/employees').expect(403);

  const operator = await signIn(accounts.operator);
  await operator.agent.get('/api/team').expect(403);
  const result = await operator.agent.get('/api/operator/employees').expect(200);
  expect(result.body.employees).toEqual(expect.arrayContaining([expect.objectContaining({ email: accounts.employee })]));
  expect(result.body.employees[0]).not.toHaveProperty('passwordHash');
  expect(result.body.employees[0]).not.toHaveProperty('sessionVersion');
});

test('운영 담당자가 부서와 계정을 관리하고 중복 팀장·이메일·마지막 운영 담당자 변경을 막는다', async () => {
  const { agent, token } = await signIn(accounts.operator);
  await agent.post('/api/operator/departments').send({ name: '지원' }).expect(403);
  const department = await agent.post('/api/operator/departments').set('X-CSRF-Token', token)
    .send({ name: '지원' }).expect(201);
  const id = department.body.department.id as number;
  await agent.patch(`/api/operator/departments/${id}`).set('X-CSRF-Token', token)
    .send({ name: '고객지원' }).expect(200);
  await agent.post('/api/operator/departments').set('X-CSRF-Token', token)
    .send({ name: '고객지원' }).expect(409);

  const input = {
    email: 'new.employee@example.test', name: '신규 직원', departmentId: id,
    role: 'manager', active: true, password: fixturePassword,
  };
  await agent.post('/api/operator/employees').set('X-CSRF-Token', token).send(input).expect(201);
  await agent.post('/api/operator/employees').set('X-CSRF-Token', token)
    .send({ ...input, email: 'second.manager@example.test' })
    .expect(409).expect((response) => expect(response.body.error.code).toBe('MANAGER_ALREADY_ASSIGNED'));
  await agent.post('/api/operator/employees').set('X-CSRF-Token', token)
    .send({ ...input, role: 'employee' }).expect(409)
    .expect((response) => expect(response.body.error.code).toBe('EMAIL_IN_USE'));
  await agent.patch(`/api/operator/employees/${operatorId}`).set('X-CSRF-Token', token)
    .send({ email: accounts.operator, name: '윤운영', departmentId: salesId, role: 'operator', active: false })
    .expect(409).expect((response) => expect(response.body.error.code).toBe('LAST_OPERATOR'));
  await signIn(input.email);
}, 15000);

test('비활성화가 기존 세션을 차단하고 재활성화 뒤에도 이전 쿠키가 살아나지 않는다', async () => {
  const first = await signIn(accounts.employee);
  const second = await signIn(accounts.employee);
  const operator = await signIn(accounts.operator);
  const setActive = (active: boolean) => operator.agent.patch(`/api/operator/employees/${employeeId}`)
    .set('X-CSRF-Token', operator.token).send({
      email: accounts.employee, name: '신직원', departmentId: salesId, role: 'employee', active,
    });

  await setActive(false).expect(200);
  await first.agent.get('/api/me').expect(401);
  const anonymous = request.agent(app);
  const session = await anonymous.get('/api/auth/session').expect(200);
  await anonymous.post('/api/auth/login').set('X-CSRF-Token', session.body.csrfToken as string)
    .send({ email: accounts.employee, password: fixturePassword }).expect(401);
  await setActive(true).expect(200);
  await second.agent.get('/api/me').expect(401);
  const fresh = await signIn(accounts.employee);
  await fresh.agent.get('/api/me').expect(200);
}, 15000);
