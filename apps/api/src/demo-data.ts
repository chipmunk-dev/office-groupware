import type { Pool, PoolClient, Client } from 'pg';
import { withEmployeeWrite } from './accounts/employee-write.js';
import { hashPassword } from './accounts/password.js';

export const demoLoginAccounts = {
  employee: { email: 'employee@portfolio.example', name: '데모 직원', role: 'employee', canPurchase: false },
  manager: { email: 'manager@portfolio.example', name: '데모 팀장', role: 'manager', canPurchase: false },
  buyer: { email: 'buyer@portfolio.example', name: '데모 구매 담당자', role: 'operator', canPurchase: true },
} as const;
const demoAccounts = Object.values(demoLoginAccounts);

type AccountRecord = { email: string; role: string; canPurchase: boolean; active: boolean };

export async function checkDemoAccounts(client: Pool | PoolClient | Client): Promise<boolean> {
  const { rows } = await client.query<AccountRecord>(
    'SELECT email, role, can_purchase AS "canPurchase", active FROM public.employees',
  );
  if (rows.length === 0) return false;
  const matches = rows.length === demoAccounts.length && demoAccounts.every((account) =>
    rows.some((row) => row.email === account.email && row.role === account.role &&
      row.canPurchase === account.canPurchase && row.active));
  if (!matches) throw new Error('기존 계정 또는 데모와 다른 계정 구성이 있는 DB를 사용할 수 없습니다.');
  return true;
}

export async function seedDemoAccounts(pool: Pool, password: string) {
  const hashes = await Promise.all(demoAccounts.map(() => hashPassword(password)));
  return withEmployeeWrite(pool, async (client) => {
    if (await checkDemoAccounts(client)) return false;
    await client.query("INSERT INTO public.departments (name) VALUES ('데모 부서') ON CONFLICT (name) DO NOTHING");
    for (const [index, account] of demoAccounts.entries()) {
      await client.query(
        `INSERT INTO public.employees (department_id, email, name, password_hash, role, can_purchase)
         SELECT id, $1, $2, $3, $4, $5 FROM public.departments WHERE name = '데모 부서'`,
        [account.email, account.name, hashes[index], account.role, account.canPurchase],
      );
    }
    return true;
  });
}

export async function resetDemoAccountPasswords(pool: Pool, password: string) {
  const hashes = await Promise.all(demoAccounts.map(() => hashPassword(password)));
  await withEmployeeWrite(pool, async (client) => {
    if (!(await checkDemoAccounts(client))) throw new Error('먼저 가상 데모 계정 3개를 생성해 주세요.');

    for (const [index, account] of demoAccounts.entries()) {
      await client.query(
        `UPDATE public.employees
         SET password_hash = $1, session_version = session_version + 1
         WHERE email = $2`,
        [hashes[index], account.email],
      );
    }
  });
}
