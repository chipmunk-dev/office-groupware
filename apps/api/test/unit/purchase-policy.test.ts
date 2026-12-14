import { expect, test } from 'vitest';
import { purchaseActionSchema } from '@groupware/contracts';
import { availableActions } from '../../src/purchases/policy.js';
import type { Account } from '../../src/accounts/session.js';
import type { DocumentState } from '../../src/purchases/policy.js';

const pending: DocumentState = { status: 'pending', authorId: 1, approverId: 2, departmentId: 1, completion: null };
const manager: Account = {
  id: 2, email: 'manager@example.test', name: '팀장', role: 'manager', departmentId: 1, sessionVersion: 0, canPurchase: false,
};

test('지정받은 같은 부서 팀장에게 결재를 허용하고 다른 부서로 옮기면 거부한다', () => {
  expect(availableActions(manager, pending)).toEqual(['approve', 'reject']);
  expect(availableActions({ ...manager, departmentId: 2 }, pending)).toEqual([]);
});

test('승인된 문서의 완료에는 구매 권한이 필요하다', () => {
  const operator: Account = { ...manager, role: 'operator', id: 5 };
  const approved = { ...pending, status: 'approved' } as const;
  expect(availableActions(operator, approved)).toEqual([]);
  expect(availableActions({ ...operator, canPurchase: true }, approved)).toEqual(['complete']);
});

test('PostgreSQL이 허용하지 않는 0년을 구매일로 받지 않는다', () => {
  const input = { action: 'complete', version: 1, purchasedOn: '0000-01-01', actualAmount: 1000 };
  expect(purchaseActionSchema.safeParse(input).success).toBe(false);
});
