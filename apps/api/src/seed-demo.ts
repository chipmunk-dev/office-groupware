import { createEmployeeSchema } from '@groupware/contracts';
import { Pool } from 'pg';
import { withEmployeeWrite } from './accounts/employee-write.js';
import { hashPassword } from './accounts/password.js';

const connectionString = process.env.DATABASE_URL;
if (!connectionString || process.env.DEMO_MODE !== 'true') {
  throw new Error('데모 계정 초기화에는 DATABASE_URL과 DEMO_MODE=true가 필요합니다.');
}
const password = createEmployeeSchema.shape.password.safeParse(process.env.DEMO_SEED_PASSWORD);
if (!password.success) throw new Error('DEMO_SEED_PASSWORD는 12~128자로 지정해 주세요.');

const demoAccounts = [
  { email: 'employee@portfolio.example', name: '데모 직원', role: 'employee', canPurchase: false },
  { email: 'manager@portfolio.example', name: '데모 팀장', role: 'manager', canPurchase: false },
  { email: 'buyer@portfolio.example', name: '데모 구매 담당자', role: 'operator', canPurchase: true },
] as const;

const pool = new Pool({ connectionString });
try {
  const hashes = await Promise.all(demoAccounts.map(() => hashPassword(password.data)));
  const inserted = await withEmployeeWrite(pool, async (client) => {
    const existing = await client.query<{ email: string; role: string; canPurchase: boolean }>(
      'SELECT email, role, can_purchase AS "canPurchase" FROM employees',
    );
    if (existing.rows.length) {
      const matches = existing.rows.length === demoAccounts.length && demoAccounts.every((account) =>
        existing.rows.some((row) => row.email === account.email && row.role === account.role && row.canPurchase === account.canPurchase));
      if (!matches) throw new Error('기존 계정이 있는 DB에는 데모 계정을 생성할 수 없습니다.');
      return false;
    }

    await client.query("INSERT INTO departments (name) VALUES ('데모 부서') ON CONFLICT (name) DO NOTHING");
    for (const [index, account] of demoAccounts.entries()) {
      await client.query(
        `INSERT INTO employees (department_id, email, name, password_hash, role, can_purchase)
         SELECT id, $1, $2, $3, $4, $5 FROM departments WHERE name = '데모 부서'`,
        [account.email, account.name, hashes[index], account.role, account.canPurchase],
      );
    }
    return true;
  });

  console.log(inserted ? '가상 직원, 팀장, 구매 담당자 계정을 생성했습니다.' : '데모 계정이 이미 존재합니다.');
} finally {
  await pool.end();
}
