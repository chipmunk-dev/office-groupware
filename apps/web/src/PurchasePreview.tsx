import { useState } from 'react';
import { Alert, Button, Paper, Stack, Typography } from '@mui/material';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { purchaseDraftSchema } from '@groupware/contracts';
import type { PurchaseDraft, PurchaseDraftInput } from '@groupware/contracts';
import { Link } from 'react-router';

import { PurchaseFields } from './purchases/PurchaseFields';
import { PageHeading } from './WorkspaceUi';
import { useSession } from './accounts/api';

const won = new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW' });

export default function PurchasePreview() {
  const [preview, setPreview] = useState<PurchaseDraft>();
  const session = useSession();
  const { control, handleSubmit } = useForm<PurchaseDraftInput, unknown, PurchaseDraft>({
    resolver: zodResolver(purchaseDraftSchema),
    defaultValues: { itemName: '', quantity: '', estimatedUnitPrice: '', neededOn: '', reason: '' },
  });

  return (
    <Stack spacing={2.5}>
      <PageHeading title="비품 구매 신청서 미리보기" description="예시 데이터를 입력하고 신청 전에 표시되는 내용을 확인하세요." />
      <div className="document-layout">
        <Paper variant="outlined" className="document-panel">
          <Stack spacing={2.5}>
            <Stack component="form" noValidate spacing={2}
              onChange={() => setPreview(undefined)} onSubmit={handleSubmit((draft) => setPreview(draft))}>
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
        <Paper component="aside" variant="outlined" className="document-panel">
          <Stack spacing={1.5} alignItems="flex-start">
            <Typography component="h2" variant="h6">구매 신청 이어가기</Typography>
            <Typography color="text.secondary">미리보기는 입력 연습용입니다. 저장과 결재 요청은 로그인 후 가능합니다.</Typography>
            <Button component={Link} to={session.data?.user ? '/purchases/new' : '/login'} variant="outlined">
              {session.data?.user ? '구매 신청서 작성' : '구매 체험 시작'}
            </Button>
          </Stack>
        </Paper>
      </div>
    </Stack>
  );
}
