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
import { PageHeading, PurchaseFlow } from '../WorkspaceUi';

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
const statusColor = { draft: 'default', pending: 'warning', approved: 'success', rejected: 'error' } as const;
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
  const role = session.data?.user?.role;
  const defaultEmpty = '아직 표시할 구매 신청이 없습니다.';
  const filters = [
    { view: null, label: '전체 신청', empty: defaultEmpty },
    { view: 'mine', label: '내 신청', empty: '아직 작성한 구매 신청이 없습니다.' },
    ...(role === 'manager' ? [{ view: 'approvals', label: '결재 대기', empty: '결재할 구매 신청이 없습니다.' }] : []),
    ...(role === 'operator' ? [{ view: 'fulfillment', label: '구매 처리 대기', empty: '구매 처리할 신청이 없습니다.' }] : []),
  ];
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
    <Stack spacing={2.5}>
      <PageHeading title="비품 구매" description="신청 내역을 확인하고 결재와 실제 구매 상태를 추적합니다."
        action={<Button component={Link} to="/purchases/new" variant="contained">새 구매 신청</Button>} />
      <nav className="document-filters" aria-label="구매 목록 보기">
        {filters.map((filter) => (
          <Link key={filter.label} to={filter.view ? `/purchases?view=${filter.view}` : '/purchases'}
            aria-current={view === filter.view ? 'page' : undefined}>{filter.label}</Link>
        ))}
      </nav>
      {query.isError && <Alert severity="error">{errorMessage(query.error)}</Alert>}
      {query.isPending && <Typography role="status">구매 신청 목록을 불러오는 중</Typography>}
      {purchases?.length === 0 && (
        <Paper variant="outlined" className="empty-state">
          <Typography fontWeight={700}>{filters.find((filter) => filter.view === view)?.empty ?? defaultEmpty}</Typography>
          {(view === null || view === 'mine') && <Button component={Link} to="/purchases/new">구매 신청서 작성</Button>}
        </Paper>
      )}
      {Boolean(purchases?.length) && (
        <TableContainer component={Paper} variant="outlined">
          <Table aria-label="비품 구매 목록" sx={{ minWidth: 570 }}>
            <TableHead>
              <TableRow><TableCell>품목</TableCell><TableCell>부서 · 작성자</TableCell><TableCell>결재 상태</TableCell><TableCell>구매 상태</TableCell></TableRow>
            </TableHead>
            <TableBody>
              {purchases?.map((purchase) => (
                <TableRow key={purchase.id} hover>
                  <TableCell component="th" scope="row"><Link className="document-link" to={`/purchases/${purchase.id}`}>{purchase.itemName}</Link></TableCell>
                  <TableCell>{purchase.departmentName} · {purchase.authorName}</TableCell>
                  <TableCell><Chip size="small" variant="outlined" color={statusColor[purchase.status]} label={statusLabel[purchase.status]} /></TableCell>
                  <TableCell>
                    {purchase.completion ? <Chip size="small" color="success" variant="outlined" label="구매 완료" />
                      : purchase.status === 'approved' ? '처리 대기' : '—'}
                  </TableCell>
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
    <Stack spacing={2.5}>
      <Link className="back-link" to="/purchases">← 구매 목록</Link>
      <PageHeading title="비품 구매 신청" description="필요한 품목과 예상 비용을 작성하세요." />
      <div className="document-layout">
        <Paper variant="outlined" className="document-panel">
          <PurchaseForm onSaved={(id) => { void navigate(`/purchases/${id}`); }} />
        </Paper>
        <Paper component="aside" variant="outlined" className="document-panel">
          <Typography component="h2" variant="h6">제출 순서</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75 }}>임시저장 후 문서에서 <b>결재 요청</b>을 눌러 팀장에게 보냅니다.</Typography>
          <PurchaseFlow current={0} />
        </Paper>
      </div>
    </Stack>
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

  const completedThrough = purchase.status === 'approved' ? (purchase.completion ? 2 : 1)
    : purchase.status === 'draft' ? -1 : 0;
  const current = purchase.status === 'rejected' || purchase.completion ? undefined : completedThrough + 1;
  const guidance = purchase.actions.includes('submit') ? '결재를 요청하면 지정된 팀장이 신청을 검토합니다.'
    : purchase.actions.includes('approve') ? '신청 내용과 예상 비용을 확인한 뒤 승인하거나 반려하세요.'
    : purchase.actions.includes('complete') ? '실제 구매일과 금액을 입력해 구매를 완료하세요.'
    : undefined;

  return (
    <Stack spacing={3}>
      <Link className="back-link" to="/purchases">← 구매 목록</Link>
      <PageHeading title={purchase.itemName} description={`구매 문서 #${purchase.id} · ${purchase.departmentName} · ${purchase.authorName}`} />
      <div className="document-layout">
        <Paper variant="outlined" className="document-panel">
          <Stack spacing={2}>
            <Typography component="h2" variant="h6">신청 내용</Typography>
            <dl className="document-facts">
              <div><dt>수량</dt><dd>{purchase.quantity}개</dd></div>
              <div><dt>예상 단가</dt><dd>{won.format(purchase.estimatedUnitPrice)}</dd></div>
              <div><dt>예상 합계</dt><dd>{won.format(purchase.quantity * purchase.estimatedUnitPrice)}</dd></div>
              <div><dt>필요일</dt><dd>{purchase.neededOn}</dd></div>
            </dl>
            <div className="document-reason">
              <Typography component="h3" variant="subtitle2">구매 사유</Typography>
              <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{purchase.reason}</Typography>
            </div>
            {purchase.completion && <Alert severity="success">
              실제 구매 {purchase.completion.purchasedOn} · {won.format(purchase.completion.actualAmount)} · {purchase.completion.completedByName}
            </Alert>}
            {action.isError && <Alert severity="error" action={<Button onClick={refresh}>다시 불러오기</Button>}>{errorMessage(action.error)}</Alert>}
            {!form && purchase.actions.length > 0 && (
              <Stack spacing={1.25} className="document-actions">
                {guidance && <Typography color="text.secondary" variant="body2">{guidance}</Typography>}
                <Stack direction="row" gap={1} flexWrap="wrap">
                  {purchase.actions.map((name) => <Button key={name} disabled={action.isPending}
                    variant={name === 'submit' || name === 'approve' || name === 'complete' ? 'contained' : 'outlined'}
                    color={name === 'reject' ? 'error' : 'primary'}
                    onClick={() => selectAction(name)}>{actionLabel[name]}</Button>)}
                </Stack>
              </Stack>
            )}
            {form === 'edit' && <PurchaseForm purchase={purchase} onSaved={() => { setForm(undefined); refresh(); }} onCancel={() => setForm(undefined)} />}
            {form === 'reject' && <RejectForm busy={action.isPending}
              onSubmit={(reason) => action.mutate({ action: 'reject', version: purchase.version, reason })} />}
            {form === 'complete' && <CompletionForm busy={action.isPending}
              onSubmit={(data) => action.mutate({ action: 'complete', version: purchase.version, ...data })} />}
            {(form === 'reject' || form === 'complete') && <Button sx={{ alignSelf: 'start' }} disabled={action.isPending} onClick={() => setForm(undefined)}>취소</Button>}
          </Stack>
        </Paper>
        <Paper component="aside" variant="outlined" className="document-panel document-status">
          <Typography component="h2" variant="h6">진행 상태</Typography>
          <Stack direction="row" gap={0.75} flexWrap="wrap" sx={{ my: 1.25 }}>
            <Chip size="small" variant="outlined" color={statusColor[purchase.status]} label={statusLabel[purchase.status]} />
            {purchase.status === 'approved' && <Chip size="small" variant="outlined" color={purchase.completion ? 'success' : 'warning'}
              label={purchase.completion ? '구매 완료' : '구매 처리 대기'} />}
          </Stack>
          {purchase.approverName && <Typography color="text.secondary" variant="body2">결재자 {purchase.approverName}</Typography>}
          <PurchaseFlow current={current} completedThrough={completedThrough} />
        </Paper>
      </div>
      <Stack spacing={1}>
        <Typography variant="h6" component="h2">처리 이력</Typography>
        <TableContainer component={Paper} variant="outlined" className="document-history">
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
