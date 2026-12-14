import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';

const adminEmail = process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;
const fixturePassword = 'browser-purchase-password';

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호').fill(fixturePassword);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('link', { name: '비품 구매', exact: true })).toBeVisible();
}

test('직원이 신청하고 팀장이 승인하면 구매 담당자가 완료하며 작성자가 결과를 확인한다', async ({ request, browser, baseURL }) => {
  test.skip(!adminEmail || !adminPassword, '검증용 운영 담당자 계정이 필요합니다.');
  if (!adminEmail || !adminPassword) return;
  const token = (await (await request.get('/api/auth/session')).json()).csrfToken as string;
  const login = await request.post('/api/auth/login', {
    headers: { 'X-CSRF-Token': token }, data: { email: adminEmail, password: adminPassword },
  });
  expect(login.ok()).toBe(true);
  const headers = { 'X-CSRF-Token': (await login.json()).csrfToken as string };
  const suffix = randomBytes(4).toString('hex');
  const dept = await request.post('/api/operator/departments', { headers, data: { name: `구매 검증 ${suffix}` } });
  expect(dept.status()).toBe(201);
  const { id: departmentId } = (await dept.json()).department as { id: number };
  const roles = ['employee', 'manager', 'operator'] as const;
  for (const role of roles) {
    const created = await request.post('/api/operator/employees', {
      headers, data: {
        departmentId, name: `구매 검증 ${role}`, email: `${role}-${suffix}@example.test`,
        role, active: true, password: fixturePassword, canPurchase: role === 'operator',
      },
    });
    expect(created.status()).toBe(201);
  }

  const employee = await browser.newPage({ baseURL });
  const manager = await browser.newPage({ baseURL });
  const buyer = await browser.newPage({ baseURL });
  const itemName = `업무용 모니터 ${suffix}`;
  try {
    await signIn(employee, `employee-${suffix}@example.test`);
    await employee.getByRole('link', { name: '비품 구매', exact: true }).click();
    await employee.getByRole('link', { name: '새 구매 신청' }).click();
    await employee.getByLabel('품목').fill(itemName);
    await employee.getByLabel('수량').fill('2');
    await employee.getByLabel('예상 단가 (원)').fill('210000');
    await employee.getByLabel('필요일').fill('2027-03-04');
    await employee.getByLabel('사유').fill('업무용 모니터 교체');
    await employee.getByRole('button', { name: '임시저장', exact: true }).click();
    await employee.getByRole('button', { name: '결재 요청' }).click();
    await expect(employee.getByText('결재 대기', { exact: true }).first()).toBeVisible();

    await signIn(manager, `manager-${suffix}@example.test`);
    await manager.getByRole('link', { name: '비품 구매', exact: true }).click();
    await manager.getByRole('link', { name: itemName }).click();
    await manager.getByRole('button', { name: '승인', exact: true }).click();
    await expect(manager.getByText('구매 처리 대기')).toBeVisible();

    await signIn(buyer, `operator-${suffix}@example.test`);
    await buyer.getByRole('link', { name: '비품 구매', exact: true }).click();
    await buyer.getByRole('link', { name: itemName }).click();
    await buyer.getByRole('button', { name: '구매 완료', exact: true }).click();
    await buyer.getByLabel('실제 구매일').fill('2027-03-01');
    await buyer.getByLabel('실제 금액 (원)').fill('410000');
    await buyer.getByRole('button', { name: '구매 완료 확정' }).click();
    await expect(buyer.getByRole('alert').getByText(/410,000/)).toBeVisible();
    await employee.reload();
    await expect(employee.getByRole('alert').getByText(/410,000/)).toBeVisible();
    await expect(employee.getByRole('table', { name: '처리 이력' }).getByText('구매 완료', { exact: true })).toBeVisible();
  } finally {
    await Promise.all([employee.close(), manager.close(), buyer.close()]);
  }
});
