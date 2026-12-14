import { z } from 'zod';
import { documentVersion, postgresDate } from './purchase.js';

export const leaveInputSchema = z.strictObject({
  startsOn: postgresDate('휴가 시작일을 입력해 주세요.'),
  endsOn: postgresDate('휴가 종료일을 입력해 주세요.'),
  reason: z.string().trim().min(1, '사유를 입력해 주세요.').max(2000),
});

export const leaveEditSchema = leaveInputSchema.extend({ version: documentVersion });
export const leaveRejectSchema = z.strictObject({
  action: z.literal('reject'), version: documentVersion,
  reason: z.string().trim().min(1, '반려 사유를 입력해 주세요.').max(2000),
});

export const leaveActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('submit'), version: documentVersion }),
  z.strictObject({ action: z.literal('withdraw'), version: documentVersion }),
  z.strictObject({ action: z.literal('approve'), version: documentVersion }),
  leaveRejectSchema,
  z.strictObject({ action: z.literal('cancel'), version: documentVersion }),
]);
export const leaveGrantSchema = z.strictObject({
  employeeId: z.int().min(1).max(2_147_483_647),
  days: z.int().min(1, '1일 이상 부여해 주세요.').max(366, '한 번에 366일까지 부여할 수 있습니다.'),
});
export type LeaveInput = z.output<typeof leaveInputSchema>;
export type LeaveAction = z.output<typeof leaveActionSchema>;

export const noticeSchema = z.strictObject({
  title: z.string().trim().min(1, '제목을 입력해 주세요.').max(120),
  body: z.string().trim().min(1, '내용을 입력해 주세요.').max(3000),
  departmentId: z.int().min(1).max(2_147_483_647).nullable(),
});
