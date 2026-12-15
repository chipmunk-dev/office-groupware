import { Router } from 'express';
import type { Pool } from 'pg';
import { loginSchema } from '@groupware/contracts';
import { HttpError, parseRequest } from '../http-error.js';
import { matchesPassword } from './password.js';
import {
  accountColumns, accountView, cookieOptions, destroySession, getCsrfToken,
  regenerateSession, requireAccount, saveSession, sessionCookieName, verifyCsrf,
} from './session.js';
import type { Account } from './session.js';

type LoginAccount = Account & { passwordHash: string };

export function createAuthRouter(pool: Pool, localHttp: boolean, demoMode: boolean) {
  const router = Router();

  router.get('/auth/session', (request, response) => {
    response.json({
      user: request.account ? accountView(request.account) : null,
      csrfToken: getCsrfToken(request),
      managementEnabled: !demoMode,
    });
  });

  router.post('/auth/login', verifyCsrf, async (request, response) => {
    const { email, password } = parseRequest(loginSchema, request.body);
    const { rows: [account] } = await pool.query<LoginAccount>(
      `SELECT ${accountColumns}, password_hash AS "passwordHash"
       FROM employees WHERE email = $1 AND active`,
      [email],
    );
    const valid = await matchesPassword(password, account?.passwordHash);
    if (!account || !valid) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', '이메일 또는 비밀번호를 확인해 주세요.');
    }

    await regenerateSession(request);
    request.session.account = { id: account.id, sessionVersion: account.sessionVersion };
    const csrfToken = getCsrfToken(request);
    await saveSession(request);
    response.json({ user: accountView(account), csrfToken, managementEnabled: !demoMode });
  });

  router.post('/auth/logout', verifyCsrf, async (request, response) => {
    await destroySession(request);
    response.clearCookie(sessionCookieName, cookieOptions(localHttp));
    response.sendStatus(204);
  });

  router.get('/me', (request, response) => {
    response.json({ user: accountView(requireAccount(request)) });
  });

  router.get('/team', async (request, response) => {
    const { departmentId } = requireAccount(request, 'manager');
    const { rows: [department] } = await pool.query(
      'SELECT id, name FROM departments WHERE id = $1',
      [departmentId],
    );
    const { rows: members } = await pool.query(
      'SELECT id, name, role FROM employees WHERE department_id = $1 AND active ORDER BY name, id',
      [departmentId],
    );
    response.json({ department, members });
  });

  return router;
}
