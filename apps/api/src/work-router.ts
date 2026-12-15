import { Router } from 'express';
import type { Pool } from 'pg';
import { noticeSchema } from '@groupware/contracts';
import { requireAccount, verifyCsrf } from './accounts/session.js';
import { lockActor } from './approvals/workflow.js';
import { requireManagement } from './demo-mode.js';
import { HttpError, parseRequest } from './http-error.js';
import { withTransaction } from './transaction.js';

export function createWorkRouter(pool: Pool, demoMode: boolean) {
  const router = Router();

  router.get('/work', async (request, response) => {
    const account = requireAccount(request);
    const { rows: [counts] } = await pool.query(
      `SELECT
        (SELECT count(*)::int FROM approval_documents WHERE author_id = $1 AND kind = 'purchase') AS "myPurchases",
        (SELECT count(*)::int FROM approval_documents WHERE author_id = $1 AND kind = 'leave') AS "myLeave",
        CASE WHEN $2 = 'manager' THEN (SELECT count(*)::int FROM approval_documents
          WHERE approver_id = $1 AND department_id = $3 AND status = 'pending') END AS "pendingApprovals",
        CASE WHEN $2 = 'operator' AND $4::boolean THEN (SELECT count(*)::int
          FROM purchase_requests p JOIN approval_documents d ON d.id = p.document_id
          LEFT JOIN purchase_fulfillments f ON f.document_id = p.document_id
          WHERE d.status = 'approved' AND f.document_id IS NULL) END AS "pendingPurchases",
        COALESCE((SELECT days FROM leave_balances WHERE employee_id = $1), 0) AS "leaveDays"`,
      [account.id, account.role, account.departmentId, account.canPurchase],
    );
    response.json(counts);
  });

  router.get('/notices', async (request, response) => {
    const account = requireAccount(request);
    const { rows: notices } = await pool.query(
      `SELECT n.id, n.title, n.body, n.created_at AS "createdAt", d.name AS "departmentName", e.name AS "authorName"
       FROM notices n JOIN employees e ON e.id = n.author_id LEFT JOIN departments d ON d.id = n.department_id
       WHERE n.department_id IS NULL OR n.department_id = $1
       ORDER BY n.id DESC`,
      [account.departmentId],
    );
    response.json({ notices });
  });

  router.post('/notices', requireManagement(demoMode), verifyCsrf, async (request, response) => {
    const identity = requireAccount(request, 'operator');
    const input = parseRequest(noticeSchema, request.body);
    const id = await withTransaction(pool, async (client) => {
      const account = await lockActor(client, identity);
      if (input.departmentId !== null) {
        const department = await client.query('SELECT 1 FROM departments WHERE id = $1', [input.departmentId]);
        if (!department.rowCount) throw new HttpError(400, 'INVALID_DEPARTMENT', '등록된 부서를 선택해 주세요.');
      }
      const inserted = await client.query<{ id: number }>(
        'INSERT INTO notices (author_id, department_id, title, body) VALUES ($1, $2, $3, $4) RETURNING id',
        [account.id, input.departmentId, input.title, input.body],
      );
      return inserted.rows[0]?.id;
    });
    response.status(201).json({ id });
  });

  return router;
}
