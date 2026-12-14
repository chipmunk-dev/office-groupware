import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

function reportBrowserErrors(page: Page) {
  page.on('pageerror', (error) => console.error('브라우저 실행 오류', error.message));
  page.on('requestfailed', (request) => {
    console.error('브라우저 요청 실패', new URL(request.url()).pathname, request.failure()?.errorText);
  });
}

test('홈에서 서버 상태를 확인하고 구매 폼의 입력 오류와 결과를 확인한다', async ({ page }) => {
  reportBrowserErrors(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '사내 그룹웨어' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('서버 연결 정상');

  await page.getByRole('link', { name: '비품 구매 신청서 미리보기' }).click();
  await expect(page).toHaveURL(/\/requests\/purchase\/new$/);
  await page.getByRole('button', { name: '입력 확인' }).click();
  await expect(page.getByText('품목을 입력해 주세요.')).toBeVisible();
  await expect(page.getByLabel('품목')).toBeFocused();

  await page.getByLabel('품목').fill('  HDMI 케이블  ');
  await page.getByLabel('수량').fill('1.5');
  await page.getByLabel('예상 단가 (원)').fill('12000');
  await page.getByLabel('필요일').fill('2027-01-21');
  await page.getByLabel('사유').fill('회의실 설치');
  await page.getByRole('button', { name: '입력 확인' }).click();
  await expect(page.getByText('수량은 1 이상의 정수로 입력해 주세요.')).toBeVisible();

  await page.getByLabel('수량').fill('2');
  await page.getByRole('button', { name: '입력 확인' }).click();
  await expect(page.getByRole('status')).toContainText('HDMI 케이블 2개');
  await expect(page.getByRole('status')).toContainText('12,000');
  await expect(page.getByRole('status')).toContainText('회의실 설치');
});

test('React 화면 경로를 직접 열고 새로고침할 수 있다', async ({ page }) => {
  reportBrowserErrors(page);
  const response = await page.goto('/requests/purchase/new');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: '비품 구매 신청서 미리보기' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: '비품 구매 신청서 미리보기' })).toBeVisible();
});

test('헬스 체크가 응답하고 없는 API 경로는 JSON 404를 반환한다', async ({ request }) => {
  const health = await request.get('/healthz');
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ status: 'ok' });

  for (const path of ['/api', '/api/missing']) {
    const response = await request.get(path, { headers: { Accept: 'text/html' } });
    expect(response.status()).toBe(404);
    expect(response.headers()['content-type']).toContain('application/json');
    expect(await response.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  }
});
