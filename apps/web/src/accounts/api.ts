import { useQuery } from '@tanstack/react-query';
import type { Role } from '@groupware/contracts';

export type Account = {
  id: number;
  email: string;
  name: string;
  departmentId: number;
  role: Role;
};

export type AuthSession = { user: Account | null; csrfToken: string; managementEnabled: boolean; demoLoginEnabled: boolean };
export type Department = { id: number; name: string };
export type Employee = Account & { active: boolean; canPurchase: boolean };
export type Team = { department: Department; members: Pick<Account, 'id' | 'name' | 'role'>[] };

export const roleLabels: Record<Role, string> = {
  employee: '직원',
  manager: '팀장',
  operator: '운영 담당자',
};

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

type ApiOptions = { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown; csrfToken?: string; signal?: AbortSignal };

export async function apiRequest<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = 'GET', body, csrfToken, signal } = options;
  const headers = new Headers({ Accept: 'application/json' });
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (csrfToken) headers.set('X-CSRF-Token', csrfToken);
  const response = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    credentials: 'same-origin',
  });

  if (!response.ok) {
    const data: { error?: { message?: string } } | undefined = await response.json().catch(() => undefined);
    throw new ApiError(response.status, data?.error?.message ?? '요청을 처리할 수 없습니다.');
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const sessionKey = ['auth-session'] as const;

export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) => apiRequest<AuthSession>('/auth/session', { signal }),
    retry: false,
  });
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : '서버에 연결할 수 없습니다.';
}
