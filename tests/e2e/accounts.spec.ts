import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';

const operatorEmail = process.env.E2E_ADMIN_EMAIL;
const operatorPassword = process.env.E2E_ADMIN_PASSWORD;
const fixturePassword = 'browser-test-password';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호').fill(password);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('heading', { name: '사내 그룹웨어' })).toBeVisible();
}

test('운영 담당자가 조직과 계정을 구성하고 직원의 로그인 중 계정을 비활성화한다', async ({ page, browser, baseURL }) => {
  test.skip(!operatorEmail || !operatorPassword, '조직 브라우저 테스트에는 검증용 운영 계정이 필요합니다.');
  if (!operatorEmail || !operatorPassword) return;
  const suffix = randomBytes(4).toString('hex');
  const department = `사업팀 ${suffix}`;
  const managerEmail = `manager-${suffix}@example.test`;
  const employeeEmail = `employee-${suffix}@example.test`;

  await signIn(page, operatorEmail, operatorPassword);
  await page.getByRole('link', { name: '조직 관리' }).click();
  await page.getByRole('button', { name: '부서 추가' }).click();
  await page.getByRole('dialog').getByLabel('부서 이름').fill(department);
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('table', { name: '부서 목록' }).getByText(department, { exact: true })).toBeVisible();

  for (const fixture of [
    { name: '테스트 팀장', email: managerEmail, role: '팀장' },
    { name: '테스트 직원', email: employeeEmail, role: '직원' },
  ]) {
    await page.getByRole('button', { name: '직원 계정 추가' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('이름', { exact: false }).fill(fixture.name);
    await dialog.getByLabel('이메일').fill(fixture.email);
    await dialog.getByRole('combobox', { name: '부서' }).click();
    await page.getByRole('option', { name: department, exact: true }).click();
    await dialog.getByRole('combobox', { name: '역할' }).click();
    await page.getByRole('option', { name: fixture.role, exact: true }).click();
    await dialog.getByLabel('비밀번호').fill(fixturePassword);
    await dialog.getByRole('button', { name: '저장', exact: true }).click();
    await expect(page.getByRole('table', { name: '직원 계정 목록' }).getByText(fixture.email)).toBeVisible();
  }

  const manager = await browser.newPage({ baseURL });
  const employee = await browser.newPage({ baseURL });
  try {
    await signIn(manager, managerEmail, fixturePassword);
    await manager.getByRole('link', { name: '내 부서' }).click();
    await expect(manager.getByRole('table', { name: '부서 구성원' }).getByText('테스트 직원')).toBeVisible();
    await expect(manager.getByRole('link', { name: '조직 관리' })).toHaveCount(0);

    await signIn(employee, employeeEmail, fixturePassword);
    await employee.goto('/organization');
    await expect(employee.getByRole('alert')).toHaveText('이 화면을 볼 권한이 없습니다.');

    const employeeRow = page.getByRole('row').filter({ hasText: employeeEmail });
    await employeeRow.getByRole('button', { name: '편집' }).click();
    await page.getByRole('checkbox', { name: '계정 활성화' }).uncheck();
    await page.getByRole('dialog').getByRole('button', { name: '저장', exact: true }).click();
    await expect(employeeRow.getByText('비활성', { exact: true })).toBeVisible();
    await employee.reload();
    await expect(employee).toHaveURL(/\/login$/);
    await expect(employee.getByRole('heading', { name: '로그인' })).toBeVisible();

    await manager.getByRole('button', { name: '로그아웃' }).click();
    await expect(manager.getByRole('heading', { name: '로그인' })).toBeVisible();
  } finally {
    await employee.close();
    await manager.close();
  }
});
