import { Box, TextField } from '@mui/material';
import { Controller } from 'react-hook-form';
import type { Control } from 'react-hook-form';
import type { PurchaseDraft, PurchaseDraftInput } from '@groupware/contracts';

export const emptyPurchase: PurchaseDraftInput = {
  itemName: '', quantity: '', estimatedUnitPrice: '', neededOn: '', reason: '',
};

export function PurchaseFields({ control }: { control: Control<PurchaseDraftInput, unknown, PurchaseDraft> }) {
  return (
    <>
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
    </>
  );
}
