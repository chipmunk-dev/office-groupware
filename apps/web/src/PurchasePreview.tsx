import { useState } from 'react';
import { Alert, Button, Paper, Stack, Typography } from '@mui/material';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { purchaseDraftSchema } from '@groupware/contracts';
import type { PurchaseDraft, PurchaseDraftInput } from '@groupware/contracts';

import { PurchaseFields } from './purchases/PurchaseFields';

const won = new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW' });

export default function PurchasePreview() {
  const [preview, setPreview] = useState<PurchaseDraft>();
  const { control, handleSubmit } = useForm<PurchaseDraftInput, unknown, PurchaseDraft>({
    resolver: zodResolver(purchaseDraftSchema),
    defaultValues: { itemName: '', quantity: '', estimatedUnitPrice: '', neededOn: '', reason: '' },
  });

  return (
    <Paper variant="outlined" sx={{ p: { xs: 3, sm: 5 } }}>
      <Stack spacing={3}>
        <Typography variant="h4" component="h1">비품 구매 신청서 미리보기</Typography>
        <Typography color="text.secondary">입력 내용을 확인할 수 있습니다. 신청서는 저장되지 않습니다.</Typography>

        <Stack
          component="form"
          noValidate
          spacing={2}
          onChange={() => setPreview(undefined)}
          onSubmit={handleSubmit((draft) => setPreview(draft))}
        >
          <PurchaseFields control={control} />
          <Button type="submit" variant="contained" sx={{ alignSelf: 'flex-start' }}>입력 확인</Button>
        </Stack>

        {preview && (
          <Alert severity="success" role="status">
            <Typography component="p" fontWeight={700}>입력 내용을 확인했습니다.</Typography>
            <Typography component="p">
              {preview.itemName} {preview.quantity}개 · 단가 {won.format(preview.estimatedUnitPrice)} · 필요일 {preview.neededOn}
            </Typography>
            <Typography component="p" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {preview.reason}
            </Typography>
          </Alert>
        )}
      </Stack>
    </Paper>
  );
}
