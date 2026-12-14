import { createEmployeeSchema } from '@groupware/contracts';
import { Pool } from 'pg';
import { withEmployeeWrite } from './accounts/employee-write.js';
import { hashPassword } from './accounts/password.js';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required.');

const input = createEmployeeSchema.pick({ email: true, password: true }).safeParse({
  email: process.env.BOOTSTRAP_ADMIN_EMAIL,
  password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
});
if (!input.success) {
  throw new Error('유효한 BOOTSTRAP_ADMIN_EMAIL과 12~128자의 BOOTSTRAP_ADMIN_PASSWORD를 지정해 주세요.');
}

const pool = new Pool({ connectionString });
try {
  const passwordHash = await hashPassword(input.data.password);
  await withEmployeeWrite(pool, async (client) => {
    const existing = await client.query("SELECT 1 FROM employees WHERE role = 'operator' LIMIT 1");
    if (existing.rowCount) throw new Error('이미 운영 담당자 계정이 있습니다.');

    await client.query("INSERT INTO departments (name) VALUES ('운영') ON CONFLICT (name) DO NOTHING");
    await client.query(
      `INSERT INTO employees (department_id, email, name, password_hash, role)
       SELECT id, $1, '운영 담당자', $2, 'operator' FROM departments WHERE name = '운영'`,
      [input.data.email, passwordHash],
    );
  });

  console.log('초기 운영 담당자 계정을 만들었습니다.');
} finally {
  await pool.end();
}
