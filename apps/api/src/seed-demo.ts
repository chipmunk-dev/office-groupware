import { createEmployeeSchema } from '@groupware/contracts';
import { Pool } from 'pg';
import { seedDemoAccounts } from './demo-data.js';

const connectionString = process.env.DATABASE_URL;
if (!connectionString || process.env.DEMO_MODE !== 'true') {
  throw new Error('데모 계정 초기화에는 DATABASE_URL과 DEMO_MODE=true가 필요합니다.');
}
const password = createEmployeeSchema.shape.password.safeParse(process.env.DEMO_SEED_PASSWORD);
if (!password.success) throw new Error('DEMO_SEED_PASSWORD는 12~128자로 지정해 주세요.');

const pool = new Pool({ connectionString });
try {
  const inserted = await seedDemoAccounts(pool, password.data);
  console.log(inserted ? '가상 직원, 팀장, 구매 담당자 계정을 생성했습니다.' : '데모 계정이 이미 존재합니다.');
} finally {
  await pool.end();
}
