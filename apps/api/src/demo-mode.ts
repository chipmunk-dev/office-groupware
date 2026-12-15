import type { RequestHandler } from 'express';
import { HttpError } from './http-error.js';

export function assertManagementEnabled(demoMode: boolean) {
  if (demoMode) throw new HttpError(403, 'DEMO_MANAGEMENT_DISABLED', '공개 데모에서는 관리 기능을 사용할 수 없습니다.');
}

export function requireManagement(demoMode: boolean): RequestHandler {
  return (_request, _response, next) => {
    assertManagementEnabled(demoMode);
    next();
  };
}
