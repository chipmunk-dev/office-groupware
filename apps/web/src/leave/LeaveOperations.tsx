import { useState } from 'react';
import {
  Alert, Button, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { leaveGrantSchema } from '@groupware/contracts';
import type { z } from 'zod';
import { apiRequest, errorMessage, useSession } from '../accounts/api';
import { PageHeading } from '../WorkspaceUi';

type CalendarEntry = { id: number; employeeName: string; startsOn: string; endsOn: string };
type Balance = { id: number; name: string; email: string; departmentName: string; days: number };

export function LeaveCalendar() {
  const session = useSession();
  const [month, setMonth] = useState('');
  const query = useQuery({
    queryKey: ['account-data', session.data?.user?.id, 'leave-calendar', month],
    queryFn: ({ signal }) => apiRequest<{ month: string; events: CalendarEntry[] }>(
      month ? `/leave/calendar?month=${encodeURIComponent(month)}` : '/leave/calendar', { signal },
    ),
    retry: false,
  });
  return (
    <Stack spacing={2}>
      <PageHeading title="팀 휴가 일정" description="선택한 달의 승인된 휴가를 확인합니다." />
      <TextField id="calendar-month" type="month" label="조회 월" value={month || query.data?.month || ''}
        slotProps={{ inputLabel: { shrink: true } }} onChange={(event) => setMonth(event.target.value)} sx={{ alignSelf: 'start' }} />
      {query.isError && <Alert severity="error">{errorMessage(query.error)}</Alert>}
      {query.isPending && <Typography role="status">일정을 불러오는 중</Typography>}
      {query.data?.events.length === 0 && <Typography>선택한 달에 승인된 휴가가 없습니다.</Typography>}
      {Boolean(query.data?.events.length) && <TableContainer component={Paper} variant="outlined">
        <Table aria-label="팀 휴가 일정">
          <TableHead><TableRow><TableCell>직원</TableCell><TableCell>시작일</TableCell><TableCell>종료일</TableCell></TableRow></TableHead>
          <TableBody>
            {query.data?.events.map((entry) => <TableRow key={entry.id}>
              <TableCell component="th" scope="row">{entry.employeeName}</TableCell>
              <TableCell>{entry.startsOn}</TableCell><TableCell>{entry.endsOn}</TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
      </TableContainer>}
    </Stack>
  );
}

export function LeaveBalances() {
  const session = useSession();
  const queryClient = useQueryClient();
  const accountKey = ['account-data', session.data?.user?.id] as const;
  const query = useQuery({
    queryKey: [...accountKey, 'leave-balances'],
    queryFn: ({ signal }) => apiRequest<{ employees: Balance[] }>('/leave/balances', { signal }),
    retry: false,
  });
  const { register, handleSubmit, control, formState: { errors } } = useForm<z.input<typeof leaveGrantSchema>>({
    resolver: zodResolver(leaveGrantSchema), defaultValues: { employeeId: 0, days: 1 },
  });
  const grant = useMutation({
    mutationFn: (body: z.output<typeof leaveGrantSchema>) =>
      apiRequest('/leave/grants', { method: 'POST', csrfToken: session.data?.csrfToken, body }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: accountKey }); },
  });
  const { ref, ...days } = register('days', { valueAsNumber: true });

  return (
    <Stack spacing={2}>
      <PageHeading title="휴가 일수 부여" description="직원별 잔여 휴가를 확인하고 사용 가능한 일수를 추가합니다." />
      {query.isError && <Alert severity="error">{errorMessage(query.error)}</Alert>}
      {grant.isError && <Alert severity="error">{errorMessage(grant.error)}</Alert>}
      {grant.isSuccess && <Alert severity="success">휴가 일수를 부여했습니다.</Alert>}
      {query.data && <>
        <Stack component="form" direction={{ xs: 'column', sm: 'row' }} gap={2} noValidate onSubmit={handleSubmit((body) => grant.mutate(body))}>
          <Controller control={control} name="employeeId" render={({ field: { ref: inputRef, onChange, ...field } }) => (
            <TextField {...field} inputRef={inputRef} id="grant-employee" label="직원" select required sx={{ minWidth: 220 }}
              onChange={(event) => onChange(Number(event.target.value))} error={Boolean(errors.employeeId)} helperText={errors.employeeId?.message}>
              <MenuItem value={0} disabled>직원을 선택해 주세요</MenuItem>
              {query.data?.employees.map((employee) => <MenuItem value={employee.id} key={employee.id}>
                {employee.name} ({employee.email})
              </MenuItem>)}
            </TextField>
          )} />
          <TextField {...days} inputRef={ref} id="grant-days" type="number" label="부여 일수" required
            error={Boolean(errors.days)} helperText={errors.days?.message} />
          <Button type="submit" variant="contained" disabled={grant.isPending}>일수 부여</Button>
        </Stack>
        <TableContainer component={Paper} variant="outlined">
          <Table aria-label="직원 휴가 잔액">
            <TableHead><TableRow><TableCell>직원</TableCell><TableCell>부서</TableCell><TableCell>잔액</TableCell></TableRow></TableHead>
            <TableBody>
              {query.data.employees.map((item) => <TableRow key={item.id}>
                <TableCell component="th" scope="row">{item.name}</TableCell><TableCell>{item.departmentName}</TableCell><TableCell>{item.days}일</TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        </TableContainer>
      </>}
    </Stack>
  );
}
