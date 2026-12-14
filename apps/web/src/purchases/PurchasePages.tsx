import { useState } from 'react';
import {
  Alert, Button, Chip, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  TextField, Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { purchaseCompletionForm, purchaseDraftSchema, purchaseRejectionFields } from '@groupware/contracts';
import type { PurchaseAction, PurchaseDraft, PurchaseDraftInput } from '@groupware/contracts';
import type { z } from 'zod';
import { apiRequest, errorMessage, useSession } from '../accounts/api';
import { emptyPurchase, PurchaseFields } from './PurchaseFields';

type Status = 'draft' | 'pending' | 'approved' | 'rejected';
type Action = PurchaseAction['action'] | 'edit';
type HistoryEntry = {
  version: number;
  action: Action | 'create';
  actorName: string;
  occurredAt: string;
  previousStatus: Status | null;
  nextStatus: Status;
  changes: Partial<PurchaseDraft> & { purchasedOn?: string; actualAmount?: number };
};
type Purchase = PurchaseDraft & {
  id: number;
  version: number;
  status: Status;
  authorId: number;
  authorName: string;
  approverName: string | null;
  departmentName: string;
  actions: Action[];
  completion: { purchasedOn: string; actualAmount: number; completedByName: string; completedAt: string } | null;
};
type Detail = Purchase & { history: HistoryEntry[] };

const statusLabel: Record<Status, string> = {
  draft: '임시저장', pending: '결재 대기', approved: '승인', rejected: '반려',
};
const actionLabel: Record<HistoryEntry['action'], string> = {
  create: '임시저장', edit: '수정', submit: '결재 요청', approve: '승인',
  reject: '반려', withdraw: '회수', complete: '구매 완료',
};
const won = new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW' });
const time = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });

function historyChange(event: HistoryEntry) {
  const { itemName, quantity, estimatedUnitPrice, neededOn, reason, purchasedOn, actualAmount } = event.changes;
  if (event.action === 'reject') return reason;
  if (event.action === 'edit' && estimatedUnitPrice !== undefined) {
    return `${itemName} · ${quantity}개 · 단가 ${won.format(estimatedUnitPrice)} · 필요일 ${neededOn}\n${reason}`;
  }
  if (event.action === 'complete' && actualAmount !== undefined) {
    return `${purchasedOn} · ${won.format(actualAmount)}`;
  }
  if (event.previousStatus && event.previousStatus !== event.nextStatus) {
    return `${statusLabel[event.previousStatus]} → ${statusLabel[event.nextStatus]}`;
  }
  return '—';
}
function purchaseQueryKey(accountId: number | undefined) {
  return ['account-data', accountId, 'purchases'] as const;
}

export function PurchaseList() {
  const session = useSession();
  const [search] = useSearchParams();
  const view = search.get('view');
  const query = useQuery({
    queryKey: purchaseQueryKey(session.data?.user?.id),
    queryFn: ({ signal }) => apiRequest<{ purchases: Purchase[] }>('/purchases', { signal }),
    retry: false,
  });

  const purchases = query.data?.purchases.filter((purchase) => {
    if (view === 'mine') return purchase.authorId === session.data?.user?.id;
    if (view === 'approvals') return purchase.actions.includes('approve');
    if (view === 'fulfillment') return purchase.actions.includes('complete');
    return true;
  });
  return (
    <Stack spacing={2}>
      <Stack direction="row" flexWrap="wrap" gap={2} justifyContent="space-between">
        <Typography variant="h4" component="h1">비품 구매</Typography>
        <Button component={Link} to="/purchases/new" variant="contained">새 구매 신청</Button>
      </Stack>
      {view && <Button component={Link} to="/purchases" sx={{ alignSelf: 'start' }}>비품 구매 전체 보기</Button>}
      {query.isError && <Alert severity="error">{errorMessage(query.error)}</Alert>}
      {query.isPending && <Typography role="status">구매 신청 목록을 불러오는 중</Typography>}
      {purchases?.length === 0 && <Typography>표시할 구매 신청이 없습니다.</Typography>}
      {Boolean(purchases?.length) && (
        <TableContainer component={Paper} variant="outlined">
          <Table aria-label="비품 구매 목록" sx={{ minWidth: 570 }}>
            <TableHead>
              <TableRow><TableCell>품목</TableCell><TableCell>부서 · 작성자</TableCell><TableCell>결재</TableCell><TableCell>구매</TableCell></TableRow>
            </TableHead>
            <TableBody>
              {purchases?.map((purchase) => (
                <TableRow key={purchase.id}>
                  <TableCell component="th" scope="row"><Button component={Link} to={`/purchases/${purchase.id}`}>{purchase.itemName}</Button></TableCell>
                  <TableCell>{purchase.departmentName} · {purchase.authorName}</TableCell>
                  <TableCell>{statusLabel[purchase.status]}</TableCell>
                  <TableCell>{purchase.completion ? '구매 완료' : purchase.status === 'approved' ? '처리 대기' : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Stack>
  );
}

function PurchaseForm({ purchase, onSaved, onCancel }: {
  purchase?: Purchase; onSaved: (id: number) => void; onCancel?: () => void;
}) {
  const session = useSession();
  const { control, handleSubmit } = useForm<PurchaseDraftInput, unknown, PurchaseDraft>({
    resolver: zodResolver(purchaseDraftSchema),
    defaultValues: purchase ? {
      itemName: purchase.itemName, quantity: String(purchase.quantity), estimatedUnitPrice: String(purchase.estimatedUnitPrice),
      neededOn: purchase.neededOn, reason: purchase.reason,
    } : emptyPurchase,
  });
  const save = useMutation({
    mutationFn: (input: PurchaseDraft) => apiRequest<{ id: number }>(purchase ? `/purchases/${purchase.id}` : '/purchases', {
      method: purchase ? 'PATCH' : 'POST',
      body: purchase ? { ...input, version: purchase.version } : input,
      csrfToken: session.data?.csrfToken,
    }),
    onSuccess: ({ id }) => onSaved(id),
  });

  return (
    <Stack component="form" spacing={2} noValidate onSubmit={handleSubmit((input) => save.mutate(input))}>
      {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
      <PurchaseFields control={control} />
      <Stack direction="row" gap={1}>
        <Button variant="contained" type="submit" disabled={save.isPending}>{purchase ? '수정 저장' : '임시저장'}</Button>
        {onCancel && <Button onClick={onCancel} disabled={save.isPending}>취소</Button>}
      </Stack>
    </Stack>
  );
}

export function NewPurchase() {
  const navigate = useNavigate();
  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 4 } }}>
      <Stack spacing={3}>
        <Typography variant="h4" component="h1">비품 구매 신청</Typography>
        <PurchaseForm onSaved={(id) => { void navigate(`/purchases/${id}`); }} />
      </Stack>
    </Paper>
  );
}

function RejectForm({ onSubmit, busy }: { onSubmit: (reason: string) => void; busy: boolean }) {
  const { register, handleSubmit, formState: { errors } } = useForm<z.input<typeof purchaseRejectionFields>>({
    resolver: zodResolver(purchaseRejectionFields), defaultValues: { reason: '' },
  });
  const { ref, ...field } = register('reason');
  return (
    <Stack component="form" spacing={2} noValidate onSubmit={handleSubmit(({ reason }) => onSubmit(reason))}>
      <TextField {...field} inputRef={ref} id="rejection-reason" label="반려 사유" required multiline
        error={Boolean(errors.reason)} helperText={errors.reason?.message} />
      <Button type="submit" disabled={busy} variant="contained" sx={{ alignSelf: 'start' }}>반려 확정</Button>
    </Stack>
  );
}

function CompletionForm({ onSubmit, busy }: {
  onSubmit: (data: z.output<typeof purchaseCompletionForm>) => void; busy: boolean;
}) {
  const { register, handleSubmit, formState: { errors } } = useForm<
    z.input<typeof purchaseCompletionForm>, unknown, z.output<typeof purchaseCompletionForm>
  >({
    resolver: zodResolver(purchaseCompletionForm), defaultValues: { purchasedOn: '', actualAmount: '' },
  });
  const { ref: dateRef, ...date } = register('purchasedOn');
  const { ref: amountRef, ...amount } = register('actualAmount');
  return (
    <Stack component="form" spacing={2} noValidate onSubmit={handleSubmit(onSubmit)}>
      <TextField {...date} inputRef={dateRef} id="purchase-date" label="실제 구매일" type="date" required
        slotProps={{ inputLabel: { shrink: true } }} error={Boolean(errors.purchasedOn)} helperText={errors.purchasedOn?.message} />
      <TextField {...amount} inputRef={amountRef} id="purchase-amount" label="실제 금액 (원)" required
        slotProps={{ htmlInput: { inputMode: 'numeric' } }} error={Boolean(errors.actualAmount)} helperText={errors.actualAmount?.message} />
      <Button type="submit" disabled={busy} variant="contained" sx={{ alignSelf: 'start' }}>구매 완료 확정</Button>
    </Stack>
  );
}

function PurchaseDocument({ purchase, refresh }: { purchase: Detail; refresh: () => void }) {
  const [form, setForm] = useState<'edit' | 'reject' | 'complete'>();
  const session = useSession();
  const action = useMutation({
    mutationFn: (body: PurchaseAction) => apiRequest(`/purchases/${purchase.id}/actions`, {
      method: 'POST', body, csrfToken: session.data?.csrfToken,
    }),
    onSuccess: () => {
      setForm(undefined);
      refresh();
    },
  });

  function selectAction(selected: Action) {
    if (selected === 'edit' || selected === 'reject' || selected === 'complete') {
      setForm(selected);
    } else {
      action.mutate({ version: purchase.version, action: selected });
    }
  }

  return (
    <Stack spacing={3}>
      <Button component={Link} to="/purchases" sx={{ alignSelf: 'start' }}>구매 목록</Button>
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 4 } }}>
        <Stack spacing={2}>
          <Typography variant="h4" component="h1">{purchase.itemName}</Typography>
          <Stack direction="row" gap={1} flexWrap="wrap">
            <Chip label={statusLabel[purchase.status]} />
            {purchase.status === 'approved' && <Chip color={purchase.completion ? 'success' : 'default'}
              label={purchase.completion ? '구매 완료' : '구매 처리 대기'} />}
          </Stack>
          <Typography>{purchase.departmentName} · {purchase.authorName}{purchase.approverName && ` · 결재자 ${purchase.approverName}`}</Typography>
          <Typography>수량 {purchase.quantity}개 · 예상 단가 {won.format(purchase.estimatedUnitPrice)} · 필요일 {purchase.neededOn}</Typography>
          <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{purchase.reason}</Typography>
          {purchase.completion && <Alert severity="success">
            구매 {purchase.completion.purchasedOn} · {won.format(purchase.completion.actualAmount)} · {purchase.completion.completedByName}
          </Alert>}
          {action.isError && <Alert severity="error" action={<Button onClick={refresh}>다시 불러오기</Button>}>{errorMessage(action.error)}</Alert>}
          {!form && <Stack direction="row" gap={1} flexWrap="wrap">
            {purchase.actions.map((name) => <Button key={name} variant="outlined" disabled={action.isPending}
              onClick={() => selectAction(name)}>{actionLabel[name]}</Button>)}
          </Stack>}
          {form === 'edit' && <PurchaseForm purchase={purchase} onSaved={() => { setForm(undefined); refresh(); }} onCancel={() => setForm(undefined)} />}
          {form === 'reject' && <RejectForm busy={action.isPending}
            onSubmit={(reason) => action.mutate({ action: 'reject', version: purchase.version, reason })} />}
          {form === 'complete' && <CompletionForm busy={action.isPending}
            onSubmit={(data) => action.mutate({ action: 'complete', version: purchase.version, ...data })} />}
          {(form === 'reject' || form === 'complete') && <Button sx={{ alignSelf: 'start' }} disabled={action.isPending} onClick={() => setForm(undefined)}>취소</Button>}
        </Stack>
      </Paper>
      <Stack spacing={1}>
        <Typography variant="h6" component="h2">처리 이력</Typography>
        <TableContainer component={Paper} variant="outlined">
          <Table aria-label="처리 이력">
            <TableHead><TableRow><TableCell>처리</TableCell><TableCell>처리자</TableCell><TableCell>시각 (한국)</TableCell><TableCell>변경</TableCell></TableRow></TableHead>
            <TableBody>
              {purchase.history.map((event) => (
                <TableRow key={event.version}>
                  <TableCell component="th" scope="row">{actionLabel[event.action]}</TableCell>
                  <TableCell>{event.actorName}</TableCell>
                  <TableCell>{time.format(new Date(event.occurredAt))}</TableCell>
                  <TableCell sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {historyChange(event)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Stack>
    </Stack>
  );
}

export function PurchaseDetail() {
  const { id } = useParams();
  const session = useSession();
  const queryClient = useQueryClient();
  const prefix = purchaseQueryKey(session.data?.user?.id);
  const query = useQuery({
    queryKey: [...prefix, id],
    queryFn: ({ signal }) => apiRequest<{ purchase: Detail }>(`/purchases/${id}`, { signal }),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (query.isPending) return <Typography role="status">문서를 불러오는 중</Typography>;
  if (query.isError) return <Alert severity="error">{errorMessage(query.error)}</Alert>;
  const purchase = query.data.purchase;
  return <PurchaseDocument key={`${purchase.id}:${purchase.version}`} purchase={purchase} refresh={() => {
    void queryClient.invalidateQueries({ queryKey: prefix });
  }} />;
}
