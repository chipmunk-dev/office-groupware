import type { PoolClient } from 'pg';
import { accountColumns } from '../accounts/session.js';
import type { Account } from '../accounts/session.js';
import { HttpError } from '../http-error.js';

export type ApprovalStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'cancelled';
export type ApprovalAction = 'edit' | 'submit' | 'withdraw' | 'approve' | 'reject';
export type ApprovalIdentity = { authorId: number; approverId: number | null; departmentId: number; status: ApprovalStatus };

export function canPerformApprovalAction(account: Account, document: ApprovalIdentity, action: ApprovalAction) {
  if (action === 'approve' || action === 'reject') {
    return account.role === 'manager' && account.id !== document.authorId &&
      account.id === document.approverId && account.departmentId === document.departmentId;
  }
  return account.id === document.authorId;
}

export function approvalActionAllowedInState(status: ApprovalStatus, action: ApprovalAction) {
  if (action === 'edit' || action === 'submit') return status === 'draft' || status === 'rejected';
  return status === 'pending';
}

export async function lockActor(client: PoolClient, identity: Account) {
  const { rows: [account] } = await client.query<Account>(
    `SELECT ${accountColumns} FROM employees WHERE id = $1 AND active AND session_version = $2 FOR SHARE`,
    [identity.id, identity.sessionVersion],
  );
  if (!account) throw new HttpError(401, 'SIGN_IN_REQUIRED', '다시 로그인해 주세요.');
  return account;
}

export async function resolveApprover(client: PoolClient, account: Account) {
  const { rows: [manager] } = await client.query<{ id: number }>(
    "SELECT id FROM employees WHERE role = 'manager' AND active AND department_id = $1 FOR SHARE",
    [account.departmentId],
  );
  if (manager?.id === account.id) throw new HttpError(409, 'SELF_APPROVAL', '자신을 결재자로 지정할 수 없습니다.');
  if (!manager) throw new HttpError(409, 'NO_APPROVER', '이 부서에 활성 팀장이 지정되지 않았습니다.');
  return manager.id;
}

export async function recordEvent(
  client: PoolClient, id: number, version: number, actorId: number,
  action: ApprovalAction | 'create' | 'complete' | 'cancel',
  previousState: ApprovalStatus | null, nextState: ApprovalStatus, changes: object,
) {
  await client.query(
    `INSERT INTO approval_events (document_id, version, actor_id, action, previous_status, next_status, changes, occurred_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, clock_timestamp())`,
    [id, version, actorId, action, previousState, nextState, JSON.stringify(changes)],
  );
}
