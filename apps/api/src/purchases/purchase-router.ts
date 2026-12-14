import { Router } from 'express';
import type { Pool, PoolClient } from 'pg';
import { purchaseActionSchema, purchaseEditSchema, purchaseInputSchema } from '@groupware/contracts';
import type { PurchaseAction, PurchaseDraft } from '@groupware/contracts';
import { requireAccount, verifyCsrf } from '../accounts/session.js';
import type { Account } from '../accounts/session.js';
import { HttpError, parseId, parseRequest } from '../http-error.js';
import { lockActor, recordEvent, resolveApprover } from '../approvals/workflow.js';
import { withTransaction } from '../transaction.js';
import { availableActions, canActOnDocument, isActionAvailable } from './policy.js';
import type { Action, DocumentState, Status } from './policy.js';

type PurchaseRow = DocumentState & PurchaseDraft & {
  id: number;
  version: number;
  authorName: string;
  approverName: string | null;
  departmentName: string;
  updatedAt: string;
};

const selectPurchase = `
  SELECT d.id, d.version, d.status, d.updated_at AS "updatedAt",
    d.author_id AS "authorId", author.name AS "authorName",
    d.approver_id AS "approverId", approver.name AS "approverName",
    d.department_id AS "departmentId", dept.name AS "departmentName",
    p.item_name AS "itemName", p.quantity, p.estimated_unit_price::float8 AS "estimatedUnitPrice",
    p.needed_on::text AS "neededOn", p.reason,
    CASE WHEN f.document_id IS NOT NULL THEN jsonb_build_object(
      'purchasedOn', f.purchased_on, 'actualAmount', f.actual_amount,
      'completedByName', buyer.name, 'completedAt', f.completed_at
    ) END AS completion
  FROM approval_documents d
  JOIN purchase_requests p ON p.document_id = d.id
  JOIN employees author ON author.id = d.author_id
  JOIN departments dept ON dept.id = d.department_id
  LEFT JOIN employees approver ON approver.id = d.approver_id
  LEFT JOIN purchase_fulfillments f ON f.document_id = d.id
  LEFT JOIN employees buyer ON buyer.id = f.completed_by
`;

const visibility = `(d.author_id = $1 OR
  ($2 = 'manager' AND d.approver_id = $1 AND d.department_id = $3) OR
  ($2 = 'operator' AND $4::boolean AND d.status = 'approved'))`;

function scope(account: Account) {
  return [account.id, account.role, account.departmentId, account.canPurchase];
}

function notFound() {
  return new HttpError(404, 'PURCHASE_NOT_FOUND', '구매 신청서를 찾을 수 없습니다.');
}

async function lockPurchase(client: PoolClient, account: Account, id: number) {
  const locked = await client.query(
    `SELECT d.id FROM approval_documents d WHERE d.kind = 'purchase' AND ${visibility} AND d.id = $5 FOR UPDATE`,
    [...scope(account), id],
  );
  if (!locked.rowCount) throw notFound();
  const { rows: [purchase] } = await client.query<PurchaseRow>(
    `${selectPurchase} WHERE ${visibility} AND d.id = $5`,
    [...scope(account), id],
  );
  if (!purchase) throw notFound();
  return purchase;
}

function checkChange(account: Account, purchase: PurchaseRow, version: number, action: Action) {
  if (!canActOnDocument(account, purchase, action)) {
    throw new HttpError(403, 'FORBIDDEN', '이 문서를 처리할 권한이 없습니다.');
  }
  if (purchase.version !== version) {
    throw new HttpError(409, 'STALE_VERSION', '문서가 변경되었습니다. 최신 문서를 다시 열어 주세요.');
  }
  if (!isActionAvailable(account, purchase, action)) {
    throw new HttpError(409, 'INVALID_TRANSITION', '현재 문서 상태에서 이 작업을 할 수 없습니다.');
  }
}

function purchaseValues(input: PurchaseDraft) {
  return [input.itemName, input.quantity, input.estimatedUnitPrice, input.neededOn, input.reason];
}

async function applyAction(client: PoolClient, account: Account, purchase: PurchaseRow, input: PurchaseAction) {
  let status = purchase.status;
  let departmentId = purchase.departmentId;
  let approverId = purchase.approverId;
  let changes: object = {};

  switch (input.action) {
    case 'submit': {
      departmentId = account.departmentId;
      approverId = await resolveApprover(client, account);
      status = 'pending';
      changes = { departmentId, approverId };
      break;
    }
    case 'withdraw':
      approverId = null;
      status = 'draft';
      break;
    case 'approve':
      status = 'approved';
      break;
    case 'reject':
      status = 'rejected';
      changes = { reason: input.reason };
      break;
    case 'complete':
      await client.query(
        `INSERT INTO purchase_fulfillments (document_id, purchased_on, actual_amount, completed_by, completed_at)
         VALUES ($1, $2, $3, $4, clock_timestamp())`,
        [purchase.id, input.purchasedOn, input.actualAmount, account.id],
      );
      changes = { purchasedOn: input.purchasedOn, actualAmount: input.actualAmount };
      break;
  }

  await client.query(
    `UPDATE approval_documents SET status = $2, approver_id = $3, department_id = $4,
       version = version + 1, updated_at = clock_timestamp() WHERE id = $1`,
    [purchase.id, status, approverId, departmentId],
  );
  await recordEvent(client, purchase.id, purchase.version + 1, account.id, input.action, purchase.status, status, changes);
}

export function createPurchaseRouter(pool: Pool) {
  const router = Router();

  router.get('/', async (request, response) => {
    const account = requireAccount(request);
    const { rows } = await pool.query<PurchaseRow>(
      `${selectPurchase} WHERE ${visibility} ORDER BY d.updated_at DESC, d.id DESC`,
      scope(account),
    );
    response.json({ purchases: rows.map((purchase) => ({ ...purchase, actions: availableActions(account, purchase) })) });
  });

  router.get('/:id', async (request, response) => {
    const account = requireAccount(request);
    const id = parseId(request.params.id);
    const { rows: [purchase] } = await pool.query<PurchaseRow & { history: unknown[] }>(
      `SELECT visible.*, (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'version', e.version, 'action', e.action, 'actorId', e.actor_id, 'actorName', employee.name,
          'previousStatus', e.previous_status, 'nextStatus', e.next_status,
          'changes', e.changes, 'occurredAt', e.occurred_at
        ) ORDER BY e.version), '[]'::jsonb)
        FROM approval_events e JOIN employees employee ON employee.id = e.actor_id
        WHERE e.document_id = visible.id
      ) AS history FROM (${selectPurchase} WHERE ${visibility} AND d.id = $5) visible`,
      [...scope(account), id],
    );
    if (!purchase) throw notFound();
    response.json({ purchase: { ...purchase, actions: availableActions(account, purchase) } });
  });

  router.post('/', verifyCsrf, async (request, response) => {
    const identity = requireAccount(request);
    const input = parseRequest(purchaseInputSchema, request.body);
    const id = await withTransaction(pool, async (client) => {
      const account = await lockActor(client, identity);
      const result = await client.query<{ id: number }>(
        "INSERT INTO approval_documents (kind, author_id, department_id) VALUES ('purchase', $1, $2) RETURNING id",
        [account.id, account.departmentId],
      );
      const document = result.rows[0];
      if (!document) throw new Error('Document insert did not return an id.');
      await client.query(
        `INSERT INTO purchase_requests (document_id, item_name, quantity, estimated_unit_price, needed_on, reason)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [document.id, ...purchaseValues(input)],
      );
      await recordEvent(client, document.id, 1, account.id, 'create', null, 'draft', input);
      return document.id;
    });
    response.location(`/api/purchases/${id}`).status(201).json({ id, version: 1 });
  });

  router.patch('/:id', verifyCsrf, async (request, response) => {
    const identity = requireAccount(request);
    const id = parseId(request.params.id);
    const { version, ...input } = parseRequest(purchaseEditSchema, request.body);
    await withTransaction(pool, async (client) => {
      const account = await lockActor(client, identity);
      const purchase = await lockPurchase(client, account, id);
      checkChange(account, purchase, version, 'edit');
      await client.query(
        `UPDATE purchase_requests SET item_name = $2, quantity = $3, estimated_unit_price = $4, needed_on = $5, reason = $6
         WHERE document_id = $1`,
        [id, ...purchaseValues(input)],
      );
      await client.query('UPDATE approval_documents SET version = version + 1, updated_at = clock_timestamp() WHERE id = $1', [id]);
      await recordEvent(client, id, version + 1, account.id, 'edit', purchase.status, purchase.status, input);
    });
    response.json({ id, version: version + 1 });
  });

  router.post('/:id/actions', verifyCsrf, async (request, response) => {
    const identity = requireAccount(request);
    const id = parseId(request.params.id);
    const input = parseRequest(purchaseActionSchema, request.body);
    await withTransaction(pool, async (client) => {
      const account = await lockActor(client, identity);
      const purchase = await lockPurchase(client, account, id);
      checkChange(account, purchase, input.version, input.action);
      await applyAction(client, account, purchase, input);
    });
    response.json({ id, version: input.version + 1 });
  });

  return router;
}
