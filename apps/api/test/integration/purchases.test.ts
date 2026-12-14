import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/accounts/password.js';
import { createSessionStore } from '../../src/accounts/session.js';
import type { PurchaseAction } from '@groupware/contracts';

const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString) throw new Error('TEST_DATABASE_URL is required.');
const schema = `test_purchases_${randomBytes(10).toString('hex')}`;
const admin = new Pool({ connectionString });
const pool = new Pool({ connectionString, options: `-c search_path=${schema}` });
const store = createSessionStore(pool);
const app = createApp(pool, fileURLToPath(new URL('../../../web/dist/', import.meta.url)), {
  localHttp: true, sessionSecret: 'purchase-integration-test-session-secret', sessionStore: store,
});

const password = 'purchase-integration-password';
let schemaCreated = false;
beforeAll(async () => {
  await admin.query(`CREATE SCHEMA ${schema}`);
  schemaCreated = true;
  const migrations = {
    databaseUrl: connectionString, schema, migrationsTable: 'pgmigrations',
    dir: fileURLToPath(new URL('../../../../db/migrations/', import.meta.url)),
    direction: 'up', advisoryLockMode: 'wait', log: () => {},
  } as const;
  await runner({ ...migrations, count: 2 });
  const hash = await hashPassword(password);
  await pool.query("INSERT INTO departments(name) VALUES ('사무'), ('타부서')");
  await pool.query(
    `INSERT INTO employees (department_id, email, name, role, password_hash)
     SELECT id, 'legacy@example.test', '기존 운영 담당자', 'operator', $1 FROM departments WHERE name = '사무'`,
    [hash],
  );
  await runner(migrations);
  const legacy = await pool.query("SELECT can_purchase FROM employees WHERE email = 'legacy@example.test'");
  expect(legacy.rows).toEqual([{ can_purchase: false }]);
  await pool.query(`
    INSERT INTO employees (department_id, email, name, role, can_purchase, password_hash)
    SELECT departments.id, email, display_name, role, can_purchase, $1
    FROM (VALUES
      ('사무', 'author@example.test', '작성자', 'employee', false),
      ('사무', 'manager@example.test', '팀장', 'manager', false),
      ('타부서', 'other@example.test', '타부서 팀장', 'manager', false),
      ('사무', 'buyer@example.test', '구매 담당', 'operator', true),
      ('사무', 'operator@example.test', '운영 담당', 'operator', false)
    ) AS fixture(department_name, email, display_name, role, can_purchase)
    JOIN departments ON name = department_name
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

async function signIn(role: string) {
  const agent = request.agent(app);
  const bootstrap = await agent.get('/api/auth/session').expect(200);
  const loggedIn = await agent.post('/api/auth/login').set('X-CSRF-Token', bootstrap.body.csrfToken as string)
    .send({ email: `${role}@example.test`, password }).expect(200);
  const token = loggedIn.body.csrfToken as string;
  return {
    agent, token,
    act: (id: number, body: PurchaseAction) => agent.post(`/api/purchases/${id}/actions`).set('X-CSRF-Token', token).send(body),
  };
}

const draft = { itemName: '모니터', quantity: 2, estimatedUnitPrice: 210000, neededOn: '2027-03-04', reason: '입사자 지급' };

async function saveDraft(user: Awaited<ReturnType<typeof signIn>>) {
  const created = await user.agent.post('/api/purchases').set('X-CSRF-Token', user.token).send(draft).expect(201);
  return created.body.id as number;
}

test('지정 결재자와 구매 권한을 적용하고 동시 완료 요청 중 한 건만 기록한다', async () => {
  const [author, manager, outsider, buyer, operator] = await Promise.all([
    signIn('author'), signIn('manager'), signIn('other'), signIn('buyer'), signIn('operator'),
  ]);
  await request(app).get('/api/purchases').expect(401);
  await author.agent.post('/api/purchases').send(draft).expect(403);
  const id = await saveDraft(author);
  await manager.agent.get(`/api/purchases/${id}`).expect(404);
  await author.act(id, { action: 'approve', version: 1 }).expect(403);
  await author.act(id, { action: 'submit', version: 1 }).expect(200);
  await outsider.act(id, { action: 'approve', version: 2 }).expect(404);
  await outsider.agent.get('/api/purchases').expect(200).expect((response) => expect(response.body.purchases).toEqual([]));
  const completion = { action: 'complete', version: 3, purchasedOn: '2027-03-01', actualAmount: 410000 } as const;
  await buyer.act(id, { ...completion, version: 2 }).expect(404);
  await manager.act(id, { action: 'approve', version: 2 }).expect(200);
  await operator.act(id, completion).expect(404);

  const outcomes = await Promise.all([buyer.act(id, completion), buyer.act(id, completion)]);
  expect(outcomes.map((response) => response.status).sort()).toEqual([200, 409]);
  await buyer.act(id, { ...completion, version: 4 }).expect(409);
  const result = await author.agent.get(`/api/purchases/${id}`).expect(200);
  expect(result.body.purchase).toMatchObject({
    status: 'approved', version: 4,
    completion: { purchasedOn: completion.purchasedOn, actualAmount: completion.actualAmount, completedByName: '구매 담당' },
  });
  expect(result.body.purchase.history.map((event: { action: string }) => event.action))
    .toEqual(['create', 'submit', 'approve', 'complete']);
  const records = await pool.query('SELECT COUNT(*)::int AS count FROM purchase_fulfillments WHERE document_id = $1', [id]);
  expect(records.rows[0]?.count).toBe(1);
}, 15000);

test('회수 후 재상신한 버전에 예전 승인을 적용하지 않고 반려 사유를 보존한다', async () => {
  const author = await signIn('author');
  const manager = await signIn('manager');
  const id = await saveDraft(author);
  await author.act(id, { action: 'submit', version: 1 }).expect(200);
  const previous = await manager.agent.get(`/api/purchases/${id}`).expect(200);
  await author.act(id, { action: 'withdraw', version: 2 }).expect(200);
  await author.act(id, { action: 'submit', version: 3 }).expect(200);
  await manager.act(id, { action: 'approve', version: previous.body.purchase.version as number }).expect(409)
    .expect((response) => expect(response.body.error.code).toBe('STALE_VERSION'));
  await manager.act(id, { action: 'reject', version: 4, reason: '   ' }).expect(400);
  await manager.act(id, { action: 'reject', version: 4, reason: '수량을 조정해 주세요.' }).expect(200);
  await author.agent.patch(`/api/purchases/${id}`).set('X-CSRF-Token', author.token)
    .send({ ...draft, quantity: 1, version: 5 }).expect(200);
  await author.act(id, { action: 'submit', version: 6 }).expect(200);
  await manager.act(id, { action: 'approve', version: 7 }).expect(200);
  const final = await author.agent.get(`/api/purchases/${id}`).expect(200);
  expect(final.body.purchase).toMatchObject({ status: 'approved', version: 8, quantity: 1 });
  expect(final.body.purchase.history).toEqual(expect.arrayContaining([
    expect.objectContaining({ action: 'reject', version: 5, changes: { reason: '수량을 조정해 주세요.' } }),
    expect.objectContaining({ action: 'edit', version: 6, changes: expect.objectContaining({ quantity: 1 }) }),
  ]));
}, 15000);

test('팀장의 자기 결재 지정을 거부하고 문서 상태를 보존한다', async () => {
  const manager = await signIn('manager');
  const id = await saveDraft(manager);
  await manager.act(id, { action: 'submit', version: 1 }).expect(409)
    .expect((response) => expect(response.body.error.code).toBe('SELF_APPROVAL'));
  await manager.agent.get(`/api/purchases/${id}`).expect(200)
    .expect((response) => expect(response.body.purchase).toMatchObject({ status: 'draft', version: 1 }));
});
