import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const adminEmail = process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;
const password = 'browser-leave-test-password';

async function signIn(page: Page, email: string, secret: string) {
  await page.goto('/login');
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호').fill(secret);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('heading', { name: '내 업무' })).toBeVisible();
}

test('휴가 부여·신청·승인·팀 일정·취소와 부서 공지를 브라우저에서 확인한다', async ({ page, request, browser, baseURL }) => {
  test.skip(!adminEmail || !adminPassword, '검증용 운영 계정이 필요합니다.');
  if (!adminEmail || !adminPassword) return;
  const bootstrap = await request.get('/api/auth/session');
  const login = await request.post('/api/auth/login', {
    headers: { 'X-CSRF-Token': (await bootstrap.json()).csrfToken as string },
    data: { email: adminEmail, password: adminPassword },
  });
  expect(login.ok()).toBe(true);
  const headers = { 'X-CSRF-Token': (await login.json()).csrfToken as string };
  const suffix = randomBytes(4).toString('hex');
  const departmentName = `휴가 검증 ${suffix}`;
  const dept = await request.post('/api/operator/departments', { headers, data: { name: departmentName } });
  expect(dept.status()).toBe(201);
  const { id: departmentId } = (await dept.json()).department as { id: number };
  const employeeEmail = `leave-staff-${suffix}@example.test`;
  const managerEmail = `leave-manager-${suffix}@example.test`;
  for (const user of [
    { name: '휴가 검증 직원', email: employeeEmail, role: 'employee' },
    { name: '휴가 검증 팀장', email: managerEmail, role: 'manager' },
  ]) {
    const created = await request.post('/api/operator/employees', {
      headers, data: { ...user, departmentId, active: true, password },
    });
    expect(created.status()).toBe(201);
  }

  const employee = await browser.newPage({ baseURL });
  const manager = await browser.newPage({ baseURL });
  try {
    await signIn(page, adminEmail, adminPassword);
    await page.getByRole('link', { name: '휴가', exact: true }).click();
    await page.getByRole('link', { name: '휴가 일수 부여' }).click();
    await page.getByRole('combobox', { name: '직원' }).click();
    await page.getByRole('option').filter({ hasText: employeeEmail }).click();
    await page.getByLabel('부여 일수').fill('5');
    await page.getByRole('button', { name: '일수 부여', exact: true }).click();
    await expect(page.getByText('휴가 일수를 부여했습니다.')).toBeVisible();

    await page.getByRole('link', { name: '공지', exact: true }).click();
    await page.getByRole('combobox', { name: '공개 범위' }).click();
    await page.getByRole('option', { name: departmentName }).click();
    const title = `부서 휴가 공지 ${suffix}`;
    await page.getByLabel('제목').fill(title);
    await page.getByLabel('내용').fill('부서 일정 확인 바랍니다.');
    await page.getByRole('button', { name: '공지 게시' }).click();
    await expect(page.getByText('공지를 게시했습니다.')).toBeVisible();

    await signIn(employee, employeeEmail, password);
    await expect(employee.getByRole('group', { name: '잔여 휴가' })).toContainText('5일');
    await employee.getByRole('link', { name: '공지', exact: true }).click();
    await expect(employee.getByRole('heading', { name: title })).toBeVisible();
    await employee.getByRole('link', { name: '휴가', exact: true }).click();
    await employee.getByRole('link', { name: '새 휴가 신청' }).click();
    await employee.getByLabel('시작일').fill('2099-03-05');
    await employee.getByLabel('종료일').fill('2099-03-06');
    await employee.getByLabel('휴가 사유').fill('개인 일정');
    await employee.getByRole('button', { name: '임시저장', exact: true }).click();
    await employee.getByRole('button', { name: '결재 요청' }).click();
    await expect(employee.getByText('결재 대기', { exact: true })).toBeVisible();
    const documentUrl = employee.url();

    await signIn(manager, managerEmail, password);
    await expect(manager.getByRole('group', { name: '결재 대기' })).toContainText('1건');
    await manager.getByRole('link', { name: '휴가 결재' }).click();
    await manager.getByRole('link', { name: '2099-03-05 ~ 2099-03-06' }).click();
    await manager.getByRole('button', { name: '승인', exact: true }).click();
    await expect(manager.getByText('2일 차감')).toBeVisible();

    await employee.getByRole('link', { name: '홈', exact: true }).click();
    await expect(employee.getByRole('group', { name: '잔여 휴가' })).toContainText('3일');
    await employee.getByRole('link', { name: '휴가', exact: true }).click();
    await employee.getByRole('link', { name: '팀 휴가 일정' }).click();
    await employee.getByLabel('조회 월').fill('2099-03');
    await expect(employee.getByRole('table', { name: '팀 휴가 일정' }).getByText('휴가 검증 직원')).toBeVisible();

    await page.goto(documentUrl);
    await page.getByRole('button', { name: '휴가 취소' }).click();
    await expect(page.getByText('2일 복구')).toBeVisible();
    await employee.reload();
    await employee.getByRole('link', { name: '홈', exact: true }).click();
    await expect(employee.getByRole('group', { name: '잔여 휴가' })).toContainText('5일');
  } finally {
    await Promise.all([employee.close(), manager.close()]);
  }
});
