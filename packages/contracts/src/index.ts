import { z } from 'zod';

function positiveInteger(message: string) {
  return z.string().trim().regex(/^\d+$/, message)
    .transform(Number)
    .pipe(z.int(message).positive(message));
}

export const purchaseDraftSchema = z.strictObject({
  itemName: z.string().trim().min(1, '품목을 입력해 주세요.').max(120, '품목은 120자까지 입력할 수 있습니다.'),
  quantity: positiveInteger('수량은 1 이상의 정수로 입력해 주세요.'),
  estimatedUnitPrice: positiveInteger('예상 단가는 1원 이상의 정수로 입력해 주세요.'),
  neededOn: z.iso.date('필요일을 입력해 주세요.'),
  reason: z.string().trim().min(1, '사유를 입력해 주세요.').max(2000, '사유는 2,000자까지 입력할 수 있습니다.'),
});

export type PurchaseDraftInput = z.input<typeof purchaseDraftSchema>;
export type PurchaseDraft = z.output<typeof purchaseDraftSchema>;
