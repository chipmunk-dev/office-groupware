import { Router } from 'express';
import type { Pool, PoolClient } from 'pg';
import { leaveActionSchema, leaveEditSchema, leaveGrantSchema, leaveInputSchema } from '@groupware/contracts';
import type { LeaveAction, LeaveInput } from '@groupware/contracts';
import { requireAccount, verifyCsrf } from '../accounts/session.js';
import type { Account } from '../accounts/session.js';
import { approvalActionAllowedInState, canPerformApprovalAction, lockActor, recordEvent, resolveApprover } from '../approvals/workflow.js';
import type { ApprovalAction, ApprovalIdentity } from '../approvals/workflow.js';
import { assertManagementEnabled, requireManagement } from '../demo-mode.js';
import { HttpError, parseId, parseRequest } from '../http-error.js';
import { withTransaction } from '../transaction.js';
import { countWeekdays, requireUpcoming, todayInSeoul } from './dates.js';

type LeaveRow = ApprovalIdentity & LeaveInput & { id: number; version: number; days: number };
type LeaveWork = ApprovalAction | 'cancel';

const selectLeave = `
  SELECT d.id, d.version, d.status, d.author_id AS "authorId", author.name AS "authorName",
    d.approver_id AS "approverId", approver.name AS "approverName",
    d.department_id AS "departmentId", dept.name AS "departmentName",
    l.starts_on::text AS "startsOn", l.ends_on::text AS "endsOn", l.days, l.reason
  FROM approval_documents d
  JOIN leave_requests l ON l.document_id = d.id
  JOIN employees author ON author.id = d.author_id
  JOIN departments dept ON dept.id = d.department_id
  LEFT JOIN employees approver ON approver.id = d.approver_id
`;

const visibility = `d.kind = 'leave' AND (d.author_id = $1 OR
  ($2 = 'manager' AND d.approver_id = $1 AND d.department_id = $3) OR
  ($2 = 'operator' AND d.status IN ('approved', 'cancelled')))`;

function scope(account: Account) {
  return [account.id, account.role, account.departmentId];
}

function notFound() {
  return new HttpError(404, 'LEAVE_NOT_FOUND', '휴가 신청서를 찾을 수 없습니다.');
}

function canAct(account: Account, leave: LeaveRow, action: LeaveWork) {
  return action === 'cancel' ? account.role === 'operator' : canPerformApprovalAction(account, leave, action);
}

function actionsFor(account: Account, leave: LeaveRow, demoMode: boolean) {
  const actions: LeaveWork[] = ['edit', 'submit', 'withdraw', 'approve', 'reject', 'cancel'];
  return actions.filter((action) => canAct(account, leave, action) && (action === 'cancel'
    ? !demoMode && leave.status === 'approved' && leave.startsOn > todayInSeoul()
    : approvalActionAllowedInState(leave.status, action)));
}

async function lockLeave(client: PoolClient, account: Account, id: number, version: number, action: LeaveWork) {
  const locked = await client.query(
    `SELECT d.id FROM approval_documents d WHERE ${visibility} AND d.id = $4 FOR UPDATE`,
    [...scope(account), id],
  );
  if (!locked.rowCount) throw notFound();
  const { rows: [leave] } = await client.query<LeaveRow>(
    `${selectLeave} WHERE ${visibility} AND d.id = $4`,
    [...scope(account), id],
  );
  if (!leave) throw notFound();
  if (!canAct(account, leave, action)) throw new HttpError(403, 'FORBIDDEN', '이 휴가를 처리할 권한이 없습니다.');
  if (leave.version !== version) throw new HttpError(409, 'STALE_VERSION', '문서가 변경되었습니다. 최신 문서를 다시 열어 주세요.');
  if (action === 'cancel' ? leave.status !== 'approved' : !approvalActionAllowedInState(leave.status, action)) {
    throw new HttpError(409, 'INVALID_TRANSITION', '현재 문서 상태에서 이 작업을 할 수 없습니다.');
  }
  return leave;
}

async function lockBalance(client: PoolClient, employeeId: number) {
  await client.query('INSERT INTO leave_balances (employee_id) VALUES ($1) ON CONFLICT DO NOTHING', [employeeId]);
  const { rows: [balance] } = await client.query<{ days: number }>(
    'SELECT days FROM leave_balances WHERE employee_id = $1 FOR UPDATE', [employeeId],
  );
  if (!balance) throw new Error('Leave balance row missing.');
  return balance.days;
}

async function recordBalanceChange(
  client: PoolClient, employeeId: number, actorId: number,
  kind: 'grant' | 'approve' | 'cancel', delta: number, documentId: number | null,
) {
  await client.query('UPDATE leave_balances SET days = days + $2 WHERE employee_id = $1', [employeeId, delta]);
  await client.query(
    'INSERT INTO leave_ledger (employee_id, document_id, actor_id, kind, delta) VALUES ($1, $2, $3, $4, $5)',
    [employeeId, documentId, actorId, kind, delta],
  );
}

async function changeLeave(client: PoolClient, account: Account, leave: LeaveRow, input: LeaveAction) {
  let status = leave.status;
  let departmentId = leave.departmentId;
  let approverId = leave.approverId;
  let changes: object = {};

  switch (input.action) {
    case 'submit':
      requireUpcoming(leave.startsOn, true);
      departmentId = account.departmentId;
      approverId = await resolveApprover(client, account);
      status = 'pending';
      changes = { approverId, departmentId };
      break;
    case 'withdraw':
      status = 'draft';
      approverId = null;
      break;
    case 'reject':
      status = 'rejected';
      changes = { reason: input.reason };
      break;
    case 'approve': {
      const remaining = await lockBalance(client, leave.authorId);
      requireUpcoming(leave.startsOn, true);
      const overlap = await client.query(
        `SELECT 1 FROM approval_documents d
         JOIN leave_requests l ON l.document_id = d.id
         WHERE d.author_id = $1 AND d.status = 'approved' AND d.id <> $2
           AND l.starts_on <= $4 AND l.ends_on >= $3 LIMIT 1`,
        [leave.authorId, leave.id, leave.startsOn, leave.endsOn],
      );
      if (overlap.rowCount) throw new HttpError(409, 'LEAVE_OVERLAP', '이미 승인된 휴가와 기간이 겹칩니다.');
      if (remaining < leave.days) throw new HttpError(409, 'INSUFFICIENT_LEAVE', '잔여 휴가가 부족합니다.');
      await recordBalanceChange(client, leave.authorId, account.id, 'approve', -leave.days, leave.id);
      status = 'approved';
      changes = { daysDeducted: leave.days };
      break;
    }
    case 'cancel':
      await lockBalance(client, leave.authorId);
      requireUpcoming(leave.startsOn, false);
      await recordBalanceChange(client, leave.authorId, account.id, 'cancel', leave.days, leave.id);
      status = 'cancelled';
      changes = { daysRestored: leave.days };
      break;
  }

  await client.query(
    `UPDATE approval_documents SET status = $2, approver_id = $3, department_id = $4,
       version = version + 1, updated_at = clock_timestamp() WHERE id = $1`,
    [leave.id, status, approverId, departmentId],
  );
  await recordEvent(client, leave.id, input.version + 1, account.id, input.action, leave.status, status, changes);
}

export function createLeaveRouter(pool: Pool, demoMode: boolean) {
  const router = Router();

  router.get('/calendar', async (request, response) => {
    const account = requireAccount(request);
    const month = request.query.month ?? todayInSeoul().slice(0, 7);
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith('0000')) {
      throw new HttpError(400, 'INVALID_MONTH', '월은 YYYY-MM 형식으로 입력해 주세요.');
    }
    const { rows: events } = await pool.query(
      `SELECT d.id, employee.name AS "employeeName", l.starts_on::text AS "startsOn", l.ends_on::text AS "endsOn"
       FROM approval_documents d JOIN leave_requests l ON l.document_id = d.id
       JOIN employees employee ON employee.id = d.author_id
       WHERE d.kind = 'leave' AND d.status = 'approved'
         AND employee.active AND employee.department_id = $1
         AND l.ends_on >= $2::date AND l.starts_on < $2::date + interval '1 month'
       ORDER BY l.starts_on, employee.name, d.id`,
      [account.departmentId, `${month}-01`],
    );
    response.json({ month, events });
  });

  router.get('/balances', requireManagement(demoMode), async (request, response) => {
    requireAccount(request, 'operator');
    const { rows: employees } = await pool.query(
      `SELECT e.id, e.name, e.email, d.name AS "departmentName", COALESCE(l.days, 0) AS days
       FROM employees e JOIN departments d ON d.id = e.department_id
       LEFT JOIN leave_balances l ON l.employee_id = e.id WHERE e.active ORDER BY e.name, e.id`,
    );
    response.json({ employees });
  });

  router.post('/grants', requireManagement(demoMode), verifyCsrf, async (request, response) => {
    const identity = requireAccount(request, 'operator');
    const input = parseRequest(leaveGrantSchema, request.body);
    const days = await withTransaction(pool, async (client) => {
      const operator = await lockActor(client, identity);
      const employee = await client.query('SELECT id FROM employees WHERE id = $1 AND active FOR SHARE', [input.employeeId]);
      if (!employee.rowCount) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', '활성 직원 계정을 찾을 수 없습니다.');
      const current = await lockBalance(client, input.employeeId);
      await recordBalanceChange(client, input.employeeId, operator.id, 'grant', input.days, null);
      return current + input.days;
    });
    response.status(201).json({ employeeId: input.employeeId, days });
  });

  router.get('/', async (request, response) => {
    const account = requireAccount(request);
    const { rows } = await pool.query<LeaveRow>(`${selectLeave} WHERE ${visibility} ORDER BY d.updated_at DESC, d.id DESC`, scope(account));
    response.json({ requests: rows.map((leave) => ({ ...leave, actions: actionsFor(account, leave, demoMode) })) });
  });

  router.get('/:id', async (request, response) => {
    const account = requireAccount(request);
    const id = parseId(request.params.id);
    const { rows: [leave] } = await pool.query<LeaveRow & { history: unknown[] }>(
      `SELECT visible.*, (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'version', e.version, 'action', e.action, 'actorName', employee.name,
          'previousStatus', e.previous_status, 'nextStatus', e.next_status,
          'changes', e.changes, 'occurredAt', e.occurred_at
        ) ORDER BY e.version), '[]'::jsonb)
        FROM approval_events e JOIN employees employee ON employee.id = e.actor_id
        WHERE e.document_id = visible.id
      ) AS history FROM (${selectLeave} WHERE ${visibility} AND d.id = $4) visible`,
      [...scope(account), id],
    );
    if (!leave) throw notFound();
    response.json({ request: { ...leave, actions: actionsFor(account, leave, demoMode) } });
  });

  router.post('/', verifyCsrf, async (request, response) => {
    const identity = requireAccount(request);
    const input = parseRequest(leaveInputSchema, request.body);
    const days = countWeekdays(input.startsOn, input.endsOn);
    const id = await withTransaction(pool, async (client) => {
      const author = await lockActor(client, identity);
      const { rows: [document] } = await client.query<{ id: number }>(
        "INSERT INTO approval_documents (kind, author_id, department_id) VALUES ('leave', $1, $2) RETURNING id",
        [author.id, author.departmentId],
      );
      if (!document) throw new Error('Document insert did not return an id.');
      await client.query('INSERT INTO leave_requests VALUES ($1, $2, $3, $4, $5)',
        [document.id, input.startsOn, input.endsOn, days, input.reason]);
      await recordEvent(client, document.id, 1, author.id, 'create', null, 'draft', { ...input, days });
      return document.id;
    });
    response.location(`/api/leave/${id}`).status(201).json({ id, version: 1 });
  });

  router.patch('/:id', verifyCsrf, async (request, response) => {
    const identity = requireAccount(request);
    const id = parseId(request.params.id);
    const { version, ...input } = parseRequest(leaveEditSchema, request.body);
    const days = countWeekdays(input.startsOn, input.endsOn);
    await withTransaction(pool, async (client) => {
      const author = await lockActor(client, identity);
      const leave = await lockLeave(client, author, id, version, 'edit');
      await client.query(
        'UPDATE leave_requests SET starts_on = $2, ends_on = $3, days = $4, reason = $5 WHERE document_id = $1',
        [id, input.startsOn, input.endsOn, days, input.reason],
      );
      await client.query('UPDATE approval_documents SET version = version + 1, updated_at = clock_timestamp() WHERE id = $1', [id]);
      await recordEvent(client, id, version + 1, author.id, 'edit', leave.status, leave.status, { ...input, days });
    });
    response.json({ id, version: version + 1 });
  });

  router.post('/:id/actions', verifyCsrf, async (request, response) => {
    const identity = requireAccount(request);
    const id = parseId(request.params.id);
    const input = parseRequest(leaveActionSchema, request.body);
    if (input.action === 'cancel') assertManagementEnabled(demoMode);
    await withTransaction(pool, async (client) => {
      await client.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      const account = await lockActor(client, identity);
      const leave = await lockLeave(client, account, id, input.version, input.action);
      await changeLeave(client, account, leave, input);
    });
    response.json({ id, version: input.version + 1 });
  });

  return router;
}
