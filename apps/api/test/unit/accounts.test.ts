import { createEmployeeSchema, updateEmployeeSchema } from '@groupware/contracts';
import { expect, test } from 'vitest';
import { hashPassword, matchesPassword } from '../../src/accounts/password.js';

test('같은 비밀번호도 서로 다른 해시로 저장되고 올바른 비밀번호만 일치한다', async () => {
  const password = 'unit-test-password';
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  expect(first).not.toBe(second);
  expect(first).not.toContain(password);
  await expect(matchesPassword(password, first)).resolves.toBe(true);
  await expect(matchesPassword('wrong-password', first)).resolves.toBe(false);
  await expect(matchesPassword(password, undefined)).resolves.toBe(false);
});

test('이메일은 정규화하고 새 계정의 비밀번호와 역할을 검증한다', () => {
  const input = {
    email: '  employee@EXAMPLE.TEST  ', name: ' 직원 ', departmentId: 1,
    role: 'employee', active: true, password: 'test-only-password',
  };

  expect(createEmployeeSchema.parse(input)).toMatchObject({ email: 'employee@example.test', name: '직원' });
  expect(createEmployeeSchema.safeParse({ ...input, password: '' }).success).toBe(false);
  expect(createEmployeeSchema.safeParse({ ...input, role: 'owner' }).success).toBe(false);
  expect(updateEmployeeSchema.parse({ ...input, password: '' }).password).toBeUndefined();
});
