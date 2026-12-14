import { randomBytes, timingSafeEqual } from 'node:crypto';
import connectPgSimple from 'connect-pg-simple';
import type { Request, RequestHandler } from 'express';
import session from 'express-session';
import type { Pool } from 'pg';
import type { Role } from '@groupware/contracts';
import { HttpError } from '../http-error.js';

export type Account = {
  id: number;
  email: string;
  name: string;
  role: Role;
  departmentId: number;
  sessionVersion: number;
  canPurchase: boolean;
};

declare module 'express-session' {
  interface SessionData {
    account?: Pick<Account, 'id' | 'sessionVersion'>;
    csrfToken?: string;
  }
}

declare global {
  namespace Express {
    interface Request {
      account?: Account;
    }
  }
}

export const accountColumns = `id, email, name, role,
  department_id AS "departmentId", session_version AS "sessionVersion", can_purchase AS "canPurchase"`;

export const sessionCookieName = 'groupware.sid';
const PgSessionStore = connectPgSimple(session);

export function createSessionStore(pool: Pool) {
  return new PgSessionStore({ pool, tableName: 'groupware_sessions', disableTouch: true });
}

export function cookieOptions(localHttp: boolean) {
  return { httpOnly: true, sameSite: 'lax' as const, secure: !localHttp, path: '/api' };
}

export function sessionMiddleware(store: session.Store, secret: string, localHttp: boolean) {
  return session({
    name: sessionCookieName,
    store,
    secret,
    resave: false,
    saveUninitialized: false,
    cookie: { ...cookieOptions(localHttp), maxAge: 8 * 60 * 60 * 1000 },
  });
}

export function regenerateSession(request: Request) {
  return new Promise<void>((resolve, reject) => {
    request.session.regenerate((error) => error ? reject(error) : resolve());
  });
}

export function saveSession(request: Request) {
  return new Promise<void>((resolve, reject) => {
    request.session.save((error) => error ? reject(error) : resolve());
  });
}

export function destroySession(request: Request) {
  return new Promise<void>((resolve, reject) => {
    request.session.destroy((error) => error ? reject(error) : resolve());
  });
}

export function getCsrfToken(request: Request) {
  request.session.csrfToken ??= randomBytes(32).toString('base64url');
  return request.session.csrfToken;
}

export const verifyCsrf: RequestHandler = (request, _response, next) => {
  const expected = request.session.csrfToken;
  const provided = request.get('x-csrf-token');
  if (!expected || !provided ||
      Buffer.byteLength(expected) !== Buffer.byteLength(provided) ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(provided))) {
    throw new HttpError(403, 'INVALID_CSRF', '보안 토큰이 만료되었습니다. 페이지를 새로고침해 주세요.');
  }

  next();
};

export function loadAccount(pool: Pool): RequestHandler {
  return async (request, _response, next) => {
    const identity = request.session.account;
    if (identity) {
      const { rows: [account] } = await pool.query<Account>(
        `SELECT ${accountColumns}
         FROM employees
         WHERE id = $1 AND active AND session_version = $2`,
        [identity.id, identity.sessionVersion],
      );
      if (account) request.account = account;
      else await regenerateSession(request);
    }
    next();
  };
}

export function requireAccount(request: Request, role?: Role): Account {
  const account = request.account;
  if (!account) throw new HttpError(401, 'SIGN_IN_REQUIRED', '로그인이 필요합니다.');
  if (role && account.role !== role) {
    throw new HttpError(403, 'FORBIDDEN', '이 기능을 사용할 권한이 없습니다.');
  }
  return account;
}

export function accountView({ id, email, name, role, departmentId }: Account) {
  return { id, email, name, role, departmentId };
}
