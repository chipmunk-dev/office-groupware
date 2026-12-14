import { z } from 'zod';

const money = z.int().min(1, '금액은 1원 이상이어야 합니다.').max(1_000_000_000_000, '금액은 1조 원까지 입력할 수 있습니다.');
const quantity = z.int().min(1, '수량은 1 이상이어야 합니다.').max(1_000_000, '수량은 100만 개까지 입력할 수 있습니다.');

export function postgresDate(message: string) {
  return z.iso.date(message).refine((value) => !value.startsWith('0000-'), '연도는 0001년 이상이어야 합니다.');
}

function integerField(schema: z.ZodNumber, message: string) {
  return z.string().trim().regex(/^\d+$/, message).transform(Number).pipe(schema);
}

export const purchaseInputSchema = z.strictObject({
  itemName: z.string().trim().min(1, '품목을 입력해 주세요.').max(120, '품목은 120자까지 입력할 수 있습니다.'),
  quantity,
  estimatedUnitPrice: money,
  neededOn: postgresDate('필요일을 입력해 주세요.'),
  reason: z.string().trim().min(1, '사유를 입력해 주세요.').max(2000, '사유는 2,000자까지 입력할 수 있습니다.'),
});

export const purchaseDraftSchema = purchaseInputSchema.extend({
  quantity: integerField(quantity, '수량은 1 이상의 정수로 입력해 주세요.'),
  estimatedUnitPrice: integerField(money, '예상 단가는 1원 이상의 정수로 입력해 주세요.'),
});

export type PurchaseDraftInput = z.input<typeof purchaseDraftSchema>;
export type PurchaseDraft = z.output<typeof purchaseDraftSchema>;

export const documentVersion = z.int().min(1).max(2_147_483_647);
export const purchaseEditSchema = purchaseInputSchema.extend({ version: documentVersion });
export const purchaseRejectionFields = z.strictObject({
  reason: z.string().trim().min(1, '반려 사유를 입력해 주세요.').max(2000),
});
export const purchaseCompletionFields = z.strictObject({
  purchasedOn: postgresDate('실제 구매일을 입력해 주세요.'),
  actualAmount: money,
});
export const purchaseCompletionForm = purchaseCompletionFields.extend({
  actualAmount: integerField(money, '실제 금액은 1원 이상의 정수로 입력해 주세요.'),
});

export const purchaseActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ version: documentVersion, action: z.literal('submit') }),
  z.strictObject({ version: documentVersion, action: z.literal('withdraw') }),
  z.strictObject({ version: documentVersion, action: z.literal('approve') }),
  purchaseRejectionFields.extend({ version: documentVersion, action: z.literal('reject') }),
  purchaseCompletionFields.extend({ version: documentVersion, action: z.literal('complete') }),
]);
export type PurchaseAction = z.output<typeof purchaseActionSchema>;
