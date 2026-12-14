import { Router } from 'express';
import type { Pool, PoolClient } from 'pg';
import { createEmployeeSchema, departmentSchema, updateEmployeeSchema } from '@groupware/contracts';
import { HttpError, parseId, parseRequest } from '../http-error.js';
import { withEmployeeWrite } from './employee-write.js';
import { hashPassword } from './password.js';
import { requireAccount, verifyCsrf } from './session.js';
import type { Account } from './session.js';

const employeeColumns = 'id, email, name, department_id AS "departmentId", role, active, can_purchase AS "canPurchase"';

async function checkOperator(client: PoolClient, account: Account) {
  const found = await client.query(
    `SELECT 1 FROM employees
     WHERE id = $1 AND active AND role = 'operator' AND session_version = $2`,
    [account.id, account.sessionVersion],
  );
  if (!found.rowCount) throw new HttpError(401, 'SIGN_IN_REQUIRED', '다시 로그인해 주세요.');
}

function mapOrganizationError(error: unknown): never {
  if (typeof error === 'object' && error !== null && 'code' in error && 'constraint' in error) {
    if (error.code === '23503' && error.constraint === 'employees_department_id_fkey') {
      throw new HttpError(400, 'INVALID_DEPARTMENT', '등록된 부서를 선택해 주세요.');
    }
    if (error.code === '23505') {
      if (error.constraint === 'employees_email_key') {
        throw new HttpError(409, 'EMAIL_IN_USE', '이미 사용 중인 이메일입니다.');
      }
      if (error.constraint === 'employees_one_manager_per_department') {
        throw new HttpError(409, 'MANAGER_ALREADY_ASSIGNED', '이 부서에 이미 팀장이 지정되어 있습니다.');
      }
      if (error.constraint === 'departments_name_key') {
        throw new HttpError(409, 'DEPARTMENT_NAME_IN_USE', '이미 등록된 부서 이름입니다.');
      }
    }
  }

  throw error;
}

export function createOrganizationRouter(pool: Pool) {
  const router = Router();

  router.use((request, _response, next) => {
    requireAccount(request, 'operator');
    next();
  });

  router.get('/departments', async (_request, response) => {
    const { rows } = await pool.query('SELECT id, name FROM departments ORDER BY name, id');
    response.json({ departments: rows });
  });

  router.post('/departments', verifyCsrf, async (request, response) => {
    const { name } = parseRequest(departmentSchema, request.body);
    const { rows: [department] } = await pool.query(
      'INSERT INTO departments(name) VALUES ($1) RETURNING id, name',
      [name],
    ).catch(mapOrganizationError);
    response.status(201).json({ department });
  });

  router.patch('/departments/:id', verifyCsrf, async (request, response) => {
    const id = parseId(request.params.id);
    const { name } = parseRequest(departmentSchema, request.body);
    const { rows: [department] } = await pool.query(
      'UPDATE departments SET name = $2 WHERE id = $1 RETURNING id, name',
      [id, name],
    ).catch(mapOrganizationError);
    if (!department) throw new HttpError(404, 'DEPARTMENT_NOT_FOUND', '부서를 찾을 수 없습니다.');
    response.json({ department });
  });

  router.get('/employees', async (_request, response) => {
    const { rows } = await pool.query(`SELECT ${employeeColumns} FROM employees ORDER BY name, id`);
    response.json({ employees: rows });
  });

  router.post('/employees', verifyCsrf, async (request, response) => {
    const account = requireAccount(request, 'operator');
    const input = parseRequest(createEmployeeSchema, request.body);
    const passwordHash = await hashPassword(input.password);
    const employee = await withEmployeeWrite(pool, async (client) => {
      await checkOperator(client, account);
      const { rows: [employee] } = await client.query(
        `INSERT INTO employees (email, name, department_id, role, active, password_hash, can_purchase)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${employeeColumns}`,
        [input.email, input.name, input.departmentId, input.role, input.active, passwordHash, input.role === 'operator' && Boolean(input.canPurchase)],
      );
      return employee;
    }).catch(mapOrganizationError);
    response.status(201).json({ employee });
  });

  router.patch('/employees/:id', verifyCsrf, async (request, response) => {
    const account = requireAccount(request, 'operator');
    const id = parseId(request.params.id);
    const input = parseRequest(updateEmployeeSchema, request.body);
    const passwordHash = input.password ? await hashPassword(input.password) : null;

    const employee = await withEmployeeWrite(pool, async (client) => {
      await checkOperator(client, account);
      const { rows: [current] } = await client.query<Pick<Account, 'role'> & { active: boolean }>(
        'SELECT role, active FROM employees WHERE id = $1',
        [id],
      );
      if (!current) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', '계정을 찾을 수 없습니다.');
      if (current.role === 'operator' && current.active && (input.role !== 'operator' || !input.active)) {
        const otherOperator = await client.query(
          "SELECT 1 FROM employees WHERE role = 'operator' AND active AND id <> $1 LIMIT 1",
          [id],
        );
        if (!otherOperator.rowCount) {
          throw new HttpError(409, 'LAST_OPERATOR', '마지막 활성 운영 담당자는 비활성화하거나 역할을 변경할 수 없습니다.');
        }
      }

      const { rows: [updated] } = await client.query(
        `UPDATE employees
         SET email = $2, name = $3, department_id = $4, role = $5, active = $6,
             password_hash = COALESCE($7::text, password_hash),
             can_purchase = CASE WHEN $5 = 'operator' THEN COALESCE($8::boolean, can_purchase) ELSE false END,
             session_version = session_version + CASE
               WHEN email IS DISTINCT FROM $2 OR department_id IS DISTINCT FROM $4
                 OR role IS DISTINCT FROM $5 OR active IS DISTINCT FROM $6 OR $7 IS NOT NULL
                 OR ($8::boolean IS NOT NULL AND can_purchase IS DISTINCT FROM $8)
               THEN 1 ELSE 0 END
         WHERE id = $1 RETURNING ${employeeColumns}`,
        [id, input.email, input.name, input.departmentId, input.role, input.active, passwordHash, input.canPurchase ?? null],
      );
      return updated;
    }).catch(mapOrganizationError);

    response.json({ employee });
  });

  return router;
}
