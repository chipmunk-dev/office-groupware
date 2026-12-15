import {
  Alert, Button, Divider, MenuItem, Paper, Stack, TextField, Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { noticeSchema } from '@groupware/contracts';
import type { z } from 'zod';
import { apiRequest, errorMessage, useSession } from './accounts/api';
import type { Department } from './accounts/api';
import { PageHeading } from './WorkspaceUi';

type Notice = { id: number; title: string; body: string; createdAt: string; departmentName: string | null; authorName: string };
const koreanDate = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium' });

function NoticeForm({ refresh }: { refresh: () => void }) {
  const session = useSession();
  const departments = useQuery({
    queryKey: ['account-data', session.data?.user?.id, 'notice-departments'],
    queryFn: ({ signal }) => apiRequest<{ departments: Department[] }>('/operator/departments', { signal }),
    retry: false,
  });
  const { register, control, reset, handleSubmit, formState: { errors } } = useForm<z.input<typeof noticeSchema>>({
    resolver: zodResolver(noticeSchema), defaultValues: { title: '', body: '', departmentId: null },
  });
  const post = useMutation({
    mutationFn: (body: z.output<typeof noticeSchema>) =>
      apiRequest('/notices', { method: 'POST', csrfToken: session.data?.csrfToken, body }),
    onSuccess: () => { reset(); refresh(); },
  });
  const { ref: titleRef, ...title } = register('title');
  const { ref: bodyRef, ...body } = register('body');
  return (
    <Stack component={Paper} variant="outlined" spacing={2} sx={{ p: 3 }}>
      <Typography component="h2" variant="h6">공지 작성</Typography>
      {post.isError && <Alert severity="error">{errorMessage(post.error)}</Alert>}
      {departments.isError && <Alert severity="error">{errorMessage(departments.error)}</Alert>}
      {post.isSuccess && <Alert severity="success">공지를 게시했습니다.</Alert>}
      <Stack component="form" spacing={2} noValidate onSubmit={handleSubmit((values) => post.mutate(values))}>
        <Controller control={control} name="departmentId" render={({ field: { ref, value, onChange, ...field } }) => (
          <TextField {...field} inputRef={ref} value={value ?? 0} onChange={({ target }) => onChange(Number(target.value) || null)}
            select id="notice-audience" label="공개 범위">
            <MenuItem value={0}>전사</MenuItem>
            {departments.data?.departments.map((department) => <MenuItem key={department.id} value={department.id}>{department.name}</MenuItem>)}
          </TextField>
        )} />
        <TextField {...title} inputRef={titleRef} id="notice-title" label="제목" required
          error={Boolean(errors.title)} helperText={errors.title?.message} />
        <TextField {...body} inputRef={bodyRef} id="notice-body" label="내용" required multiline minRows={3}
          error={Boolean(errors.body)} helperText={errors.body?.message} />
        <Button type="submit" variant="contained" disabled={post.isPending} sx={{ alignSelf: 'start' }}>공지 게시</Button>
      </Stack>
    </Stack>
  );
}

export function Notices() {
  const session = useSession();
  const queryClient = useQueryClient();
  const queryKey = ['account-data', session.data?.user?.id, 'notices'] as const;
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => apiRequest<{ notices: Notice[] }>('/notices', { signal }),
    retry: false,
  });
  return (
    <Stack spacing={3}>
      <PageHeading title="공지" description="회사와 내 부서에 게시된 소식을 확인합니다." />
      {session.data?.user?.role === 'operator' && session.data.managementEnabled && <NoticeForm refresh={() => { void queryClient.invalidateQueries({ queryKey }); }} />}
      {query.isPending && <Typography role="status">공지를 불러오는 중</Typography>}
      {query.isError && <Alert severity="error">{errorMessage(query.error)}</Alert>}
      {query.data?.notices.length === 0 && <Paper variant="outlined" className="empty-state">
        <Typography>게시된 공지가 없습니다.</Typography>
      </Paper>}
      {query.data?.notices.map((notice) => (
        <Paper key={notice.id} component="article" variant="outlined" className="document-panel">
          <Stack spacing={1}>
            <Typography component="h2" variant="h6">{notice.title}</Typography>
            <Typography variant="body2" color="text.secondary">
              {notice.departmentName ?? '전사'} · {notice.authorName} · {koreanDate.format(new Date(notice.createdAt))}
            </Typography>
            <Divider />
            <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{notice.body}</Typography>
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}
