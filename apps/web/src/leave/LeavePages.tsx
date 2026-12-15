import { useState } from 'react';
import {
  Alert, Button, Chip, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { PageHeading } from '../WorkspaceUi';
import { leaveInputSchema, leaveRejectSchema } from '@groupware/contracts';
import type { LeaveInput, LeaveAction } from '@groupware/contracts';
import { apiRequest, errorMessage, useSession } from '../accounts/api';

type Status = 'draft' | 'pending' | 'approved' | 'rejected' | 'cancelled';
type Action = LeaveAction['action'] | 'edit';
type Leave = LeaveInput & {
  id: number; version: number; status: Status; days: number;
  authorId: number; authorName: string; approverName: string | null; departmentName: string;
  actions: Action[];
};
type History = {
  version: number; actorName: string; occurredAt: string; action: Action | 'create';
  changes: { reason?: string; daysDeducted?: number; daysRestored?: number };
};
type Detail = Leave & { history: History[] };

const statusText: Record<Status, string> = {
  draft: '임시저장', pending: '결재 대기', approved: '승인', rejected: '반려', cancelled: '취소',
};
const actionText: Record<History['action'], string> = {
  create: '임시저장', edit: '수정', submit: '결재 요청', withdraw: '회수',
  approve: '승인', reject: '반려', cancel: '휴가 취소',
};
const dateTime = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });

export function LeaveList() {
  const session = useSession();
  const id = session.data?.user?.id;
  const [search] = useSearchParams();
  const view = search.get('view');
  const query = useQuery({
    queryKey: ['account-data', id, 'leave'],
    queryFn: ({ signal }) => apiRequest<{ requests: Leave[] }>('/leave', { signal }),
    retry: false,
  });
  const requests = query.data?.requests.filter((leave) => {
    if (view === 'mine') return leave.authorId === id;
    if (view === 'approvals') return leave.actions.includes('approve');
    return true;
  });

  return (
    <Stack spacing={2.5}>
      <PageHeading title="휴가 신청" description="휴가를 신청하고 결재 상태를 확인합니다."
        action={<Button component={Link} to="/leave/new" variant="contained">새 휴가 신청</Button>} />
      <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
        <nav className="document-filters" aria-label="휴가 목록 보기">
          <Link to="/leave" aria-current={!view ? 'page' : undefined}>전체 신청</Link>
          <Link to="/leave?view=mine" aria-current={view === 'mine' ? 'page' : undefined}>내 휴가</Link>
          {session.data?.user?.role === 'manager' && <Link to="/leave?view=approvals"
            aria-current={view === 'approvals' ? 'page' : undefined}>결재 대기</Link>}
        </nav>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button component={Link} to="/leave/calendar">팀 휴가 일정</Button>
          {session.data?.user?.role === 'operator' && session.data.managementEnabled && <Button component={Link} to="/leave/balances">휴가 일수 부여</Button>}
        </Stack>
      </Stack>
      {query.isPending && <Typography role="status">휴가 목록을 불러오는 중</Typography>}
      {query.isError && <Alert severity="error">{errorMessage(query.error)}</Alert>}
      {requests?.length === 0 && <Paper variant="outlined" className="empty-state">
        <Typography>{view === 'approvals' ? '결재할 휴가 신청이 없습니다.' : '표시할 휴가 신청이 없습니다.'}</Typography>
      </Paper>}
      {requests && requests.length > 0 && (
        <TableContainer component={Paper} variant="outlined">
          <Table aria-label="휴가 신청 목록" sx={{ minWidth: 520 }}>
            <TableHead><TableRow><TableCell>휴가 기간</TableCell><TableCell>작성자</TableCell><TableCell>일수</TableCell><TableCell>상태</TableCell></TableRow></TableHead>
            <TableBody>
              {requests.map((leave) => (
                <TableRow key={leave.id} hover>
                  <TableCell component="th" scope="row"><Link className="document-link" to={`/leave/${leave.id}`}>{leave.startsOn} ~ {leave.endsOn}</Link></TableCell>
                  <TableCell>{leave.authorName}</TableCell><TableCell>{leave.days}일</TableCell><TableCell>{statusText[leave.status]}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Stack>
  );
}

function LeaveForm({ leave, onSave, onCancel }: { leave?: Leave; onSave: (id: number) => void; onCancel?: () => void }) {
  const session = useSession();
  const { register, handleSubmit, formState: { errors } } = useForm<LeaveInput>({
    resolver: zodResolver(leaveInputSchema),
    defaultValues: { startsOn: leave?.startsOn ?? '', endsOn: leave?.endsOn ?? '', reason: leave?.reason ?? '' },
  });
  const save = useMutation({
    mutationFn: (input: LeaveInput) => apiRequest<{ id: number }>(leave ? `/leave/${leave.id}` : '/leave', {
      method: leave ? 'PATCH' : 'POST',
      csrfToken: session.data?.csrfToken, body: leave ? { ...input, version: leave.version } : input,
    }),
    onSuccess: ({ id }) => onSave(id),
  });
  const { ref: startsRef, ...starts } = register('startsOn');
  const { ref: endsRef, ...ends } = register('endsOn');
  const { ref: reasonRef, ...reason } = register('reason');

  return (
    <Stack component="form" spacing={2} noValidate onSubmit={handleSubmit((input) => save.mutate(input))}>
      {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}
      <TextField {...starts} inputRef={startsRef} id="leave-start" type="date" label="시작일" required
        slotProps={{ inputLabel: { shrink: true } }} error={Boolean(errors.startsOn)} helperText={errors.startsOn?.message} />
      <TextField {...ends} inputRef={endsRef} id="leave-end" type="date" label="종료일" required
        slotProps={{ inputLabel: { shrink: true } }} error={Boolean(errors.endsOn)} helperText={errors.endsOn?.message} />
      <TextField {...reason} inputRef={reasonRef} id="leave-reason" label="휴가 사유" multiline minRows={2} required
        error={Boolean(errors.reason)} helperText={errors.reason?.message} />
      <Stack direction="row" gap={1}>
        <Button type="submit" variant="contained" disabled={save.isPending}>{leave ? '수정 저장' : '임시저장'}</Button>
        {onCancel && <Button onClick={onCancel} disabled={save.isPending}>닫기</Button>}
      </Stack>
    </Stack>
  );
}

export function NewLeave() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const session = useSession();
  return (
    <Stack component={Paper} variant="outlined" spacing={2} sx={{ p: 3 }}>
      <Typography component="h1" variant="h4">새 휴가 신청</Typography>
      <Typography color="text.secondary">한국 시간 기준 월요일부터 금요일까지 전일 단위로 계산합니다.</Typography>
      <LeaveForm onSave={(id) => {
        void queryClient.invalidateQueries({ queryKey: ['account-data', session.data?.user?.id] });
        void navigate(`/leave/${id}`);
      }} />
    </Stack>
  );
}

function LeaveReject({ version, onSubmit, busy }: { version: number; onSubmit: (body: LeaveAction) => void; busy: boolean }) {
  const { register, handleSubmit, formState: { errors } } = useForm<Extract<LeaveAction, { action: 'reject' }>>({
    resolver: zodResolver(leaveRejectSchema), defaultValues: { action: 'reject', version, reason: '' },
  });
  const { ref, ...reason } = register('reason');
  return (
    <Stack component="form" spacing={2} noValidate onSubmit={handleSubmit(onSubmit)}>
      <TextField {...reason} inputRef={ref} id="leave-rejection" label="반려 사유" required
        error={Boolean(errors.reason)} helperText={errors.reason?.message} />
      <Button type="submit" disabled={busy} variant="outlined" sx={{ alignSelf: 'start' }}>반려 확정</Button>
    </Stack>
  );
}

function LeaveDocument({ leave, refresh }: { leave: Detail; refresh: () => void }) {
  const session = useSession();
  const [mode, setMode] = useState<'edit' | 'reject'>();
  const update = useMutation({
    mutationFn: (body: LeaveAction) => apiRequest(`/leave/${leave.id}/actions`, {
      method: 'POST', csrfToken: session.data?.csrfToken, body,
    }),
    onSuccess: () => { setMode(undefined); refresh(); },
  });

  return (
    <Stack spacing={2}>
      <Button component={Link} to="/leave" sx={{ alignSelf: 'start' }}>휴가 목록</Button>
      <Stack component={Paper} variant="outlined" spacing={2} sx={{ p: 3 }}>
        <Typography component="h1" variant="h4">휴가 신청서</Typography>
        <Chip label={statusText[leave.status]} sx={{ alignSelf: 'start' }} />
        <Typography>{leave.departmentName} · {leave.authorName}{leave.approverName && ` · 결재자 ${leave.approverName}`}</Typography>
        <Typography>{leave.startsOn} ~ {leave.endsOn} · 평일 {leave.days}일</Typography>
        <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{leave.reason}</Typography>
        {update.isError && <Alert severity="error" action={<Button onClick={refresh}>다시 불러오기</Button>}>{errorMessage(update.error)}</Alert>}
        {!mode && <Stack direction="row" gap={1} flexWrap="wrap">
          {leave.actions.map((action) => (
            <Button key={action} variant="outlined" disabled={update.isPending}
              onClick={() => action === 'edit' || action === 'reject' ? setMode(action) : update.mutate({ action, version: leave.version })}>
              {actionText[action]}
            </Button>
          ))}
        </Stack>}
        {mode === 'edit' && <LeaveForm leave={leave} onSave={() => { setMode(undefined); refresh(); }} onCancel={() => setMode(undefined)} />}
        {mode === 'reject' && <LeaveReject version={leave.version} busy={update.isPending} onSubmit={(body) => update.mutate(body)} />}
        {mode === 'reject' && <Button onClick={() => setMode(undefined)} sx={{ alignSelf: 'start' }}>닫기</Button>}
      </Stack>
      <Typography component="h2" variant="h6">처리 이력</Typography>
      <TableContainer component={Paper} variant="outlined">
        <Table aria-label="휴가 처리 이력">
          <TableHead><TableRow><TableCell>처리</TableCell><TableCell>처리자</TableCell><TableCell>시각 (한국)</TableCell><TableCell>내역</TableCell></TableRow></TableHead>
          <TableBody>
            {leave.history.map((event) => (
              <TableRow key={event.version}>
                <TableCell component="th" scope="row">{actionText[event.action]}</TableCell>
                <TableCell>{event.actorName}</TableCell><TableCell>{dateTime.format(new Date(event.occurredAt))}</TableCell>
                <TableCell sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {event.action === 'reject' ? event.changes.reason
                    : event.changes.daysDeducted ? `${event.changes.daysDeducted}일 차감`
                      : event.changes.daysRestored ? `${event.changes.daysRestored}일 복구` : '—'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
}

export function LeaveDetail() {
  const { id } = useParams();
  const session = useSession();
  const queryClient = useQueryClient();
  const accountKey = ['account-data', session.data?.user?.id] as const;
  const query = useQuery({
    queryKey: [...accountKey, 'leave', id],
    queryFn: ({ signal }) => apiRequest<{ request: Detail }>(`/leave/${id}`, { signal }),
    retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  if (query.isPending) return <Typography role="status">휴가 신청서를 불러오는 중</Typography>;
  if (query.isError) return <Alert severity="error">{errorMessage(query.error)}</Alert>;
  const leave = query.data.request;
  return <LeaveDocument key={`${leave.id}:${leave.version}`} leave={leave} refresh={() => {
    void queryClient.invalidateQueries({ queryKey: accountKey });
  }} />;
}
