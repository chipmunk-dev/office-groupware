import type { ErrorRequestHandler } from 'express';
import type { z } from 'zod';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function parseRequest<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new HttpError(400, 'INVALID_INPUT', parsed.error.issues[0]?.message ?? '입력값을 확인해 주세요.');
  }
  return parsed.data;
}

export function parseId(input: unknown): number {
  const id = typeof input === 'string' && /^[1-9]\d*$/.test(input) ? Number(input) : NaN;
  if (!Number.isInteger(id) || id > 2147483647) {
    throw new HttpError(400, 'INVALID_ID', '유효한 식별자를 입력해 주세요.');
  }
  return id;
}

export const apiErrorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large') {
    const status = error.type === 'entity.too.large' ? 413 : 400;
    response.status(status).json({ error: { code: 'INVALID_BODY', message: '요청 본문을 확인해 주세요.' } });
    return;
  }
  console.error('API request failed:', error instanceof Error ? error.name : 'Unknown error');
  response.status(500).json({ error: { code: 'INTERNAL_ERROR', message: '요청을 처리할 수 없습니다.' } });
};
