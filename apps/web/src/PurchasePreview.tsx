import { useState } from 'react';
import { Alert, Box, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { purchaseDraftSchema } from '@groupware/contracts';
import type { PurchaseDraft, PurchaseDraftInput } from '@groupware/contracts';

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
          <Controller
            control={control}
            name="itemName"
            render={({ field: { ref, ...field }, fieldState }) => (
              <TextField {...field} inputRef={ref} id="item-name" label="품목" required
                error={fieldState.invalid} helperText={fieldState.error?.message} />
            )}
          />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <Controller
              control={control}
              name="quantity"
              render={({ field: { ref, ...field }, fieldState }) => (
                <TextField {...field} inputRef={ref} id="quantity" label="수량" required
                  slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                  error={fieldState.invalid} helperText={fieldState.error?.message} />
              )}
            />
            <Controller
              control={control}
              name="estimatedUnitPrice"
              render={({ field: { ref, ...field }, fieldState }) => (
                <TextField {...field} inputRef={ref} id="estimated-unit-price" label="예상 단가 (원)" required
                  slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                  error={fieldState.invalid} helperText={fieldState.error?.message} />
              )}
            />
          </Box>
          <Controller
            control={control}
            name="neededOn"
            render={({ field: { ref, ...field }, fieldState }) => (
              <TextField {...field} inputRef={ref} id="needed-on" label="필요일" type="date" required
                slotProps={{ inputLabel: { shrink: true } }}
                error={fieldState.invalid} helperText={fieldState.error?.message} />
            )}
          />
          <Controller
            control={control}
            name="reason"
            render={({ field: { ref, ...field }, fieldState }) => (
              <TextField {...field} inputRef={ref} id="reason" label="사유" required multiline minRows={3}
                error={fieldState.invalid} helperText={fieldState.error?.message} />
            )}
          />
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
