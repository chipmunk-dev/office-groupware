import { useState } from 'react';
import {
  Alert, Button, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, errorMessage, roleLabels, sessionKey, useSession } from './api';
import type { Department, Employee } from './api';
import { DepartmentDialog, EmployeeDialog } from './OrganizationDialogs';
import { PageHeading } from '../WorkspaceUi';

type Dialog = { kind: 'department'; department?: Department } | { kind: 'employee'; employee?: Employee };

export function OrganizationPage() {
  const [dialog, setDialog] = useState<Dialog>();
  const session = useSession();
  const queryClient = useQueryClient();
  const queryPrefix = ['account-data', session.data?.user?.id, 'organization'] as const;
  const departments = useQuery({
    queryKey: [...queryPrefix, 'departments'],
    queryFn: ({ signal }) => apiRequest<{ departments: Department[] }>('/operator/departments', { signal }),
    retry: false,
  });
  const employees = useQuery({
    queryKey: [...queryPrefix, 'employees'],
    queryFn: ({ signal }) => apiRequest<{ employees: Employee[] }>('/operator/employees', { signal }),
    retry: false,
  });

  const departmentList = departments.data?.departments ?? [];
  const departmentNames = new Map(departmentList.map(({ id, name }) => [id, name]));
  const csrfToken = session.data?.csrfToken;

  function closeDialog() {
    setDialog(undefined);
  }

  function refreshOrganization() {
    closeDialog();
    void queryClient.invalidateQueries({ queryKey: queryPrefix });
    void queryClient.invalidateQueries({ queryKey: sessionKey });
  }

  return (
    <Stack spacing={4}>
      <PageHeading title="조직 관리" description="부서와 직원 계정을 관리하고 역할과 구매 권한을 설정합니다." />
      <Stack component="section" spacing={1.5}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography component="h2" variant="h6">부서</Typography>
          <Button variant="contained" onClick={() => setDialog({ kind: 'department' })}>부서 추가</Button>
        </Stack>
        {departments.isPending && <Typography role="status">부서를 불러오는 중</Typography>}
        {departments.isError && <Alert severity="error">{errorMessage(departments.error)}</Alert>}
        {departments.data && (
          <TableContainer component={Paper} variant="outlined">
            <Table aria-label="부서 목록">
              <TableHead><TableRow><TableCell>부서 이름</TableCell><TableCell align="right">관리</TableCell></TableRow></TableHead>
              <TableBody>
                {departmentList.map((department) => (
                  <TableRow key={department.id}>
                    <TableCell component="th" scope="row">{department.name}</TableCell>
                    <TableCell align="right"><Button onClick={() => setDialog({ kind: 'department', department })}>편집</Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Stack>

      <Stack component="section" spacing={1.5}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography component="h2" variant="h6">직원 계정</Typography>
          <Button variant="contained" disabled={!departmentList.length} onClick={() => setDialog({ kind: 'employee' })}>직원 계정 추가</Button>
        </Stack>
        {employees.isPending && <Typography role="status">직원 계정을 불러오는 중</Typography>}
        {employees.isError && <Alert severity="error">{errorMessage(employees.error)}</Alert>}
        {employees.data && (
          <TableContainer component={Paper} variant="outlined">
            <Table aria-label="직원 계정 목록" sx={{ minWidth: 630 }}>
              <TableHead>
                <TableRow>
                  <TableCell>이름</TableCell><TableCell>이메일</TableCell><TableCell>부서</TableCell>
                  <TableCell>역할</TableCell><TableCell>상태</TableCell><TableCell align="right">관리</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {employees.data.employees.map((employee) => (
                  <TableRow key={employee.id}>
                    <TableCell component="th" scope="row">{employee.name}</TableCell>
                    <TableCell>{employee.email}</TableCell>
                    <TableCell>{departmentNames.get(employee.departmentId) ?? '—'}</TableCell>
                    <TableCell>{roleLabels[employee.role]}</TableCell>
                    <TableCell>{employee.active ? '활성' : '비활성'}</TableCell>
                    <TableCell align="right"><Button onClick={() => setDialog({ kind: 'employee', employee })}>편집</Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Stack>

      {csrfToken && dialog?.kind === 'department' &&
        <DepartmentDialog department={dialog.department} csrfToken={csrfToken} onClose={closeDialog} onSaved={refreshOrganization} />}
      {csrfToken && dialog?.kind === 'employee' &&
        <EmployeeDialog employee={dialog.employee} departments={departmentList} csrfToken={csrfToken} onClose={closeDialog} onSaved={refreshOrganization} />}
    </Stack>
  );
}
