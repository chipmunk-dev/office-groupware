import {
  Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  MenuItem, Stack, TextField,
} from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { departmentSchema, roleSchema, updateEmployeeSchema } from '@groupware/contracts';
import type { z } from 'zod';
import { apiRequest, errorMessage, roleLabels } from './api';
import type { Department, Employee } from './api';

type DialogProps = { csrfToken: string; onClose: () => void; onSaved: () => void };

export function DepartmentDialog({ department, csrfToken, onClose, onSaved }: DialogProps & { department?: Department }) {
  const { register, handleSubmit, formState: { errors } } = useForm<z.input<typeof departmentSchema>>({
    resolver: zodResolver(departmentSchema),
    defaultValues: { name: department?.name ?? '' },
  });
  const mutation = useMutation({
    mutationFn: (body: z.output<typeof departmentSchema>) =>
      apiRequest(department ? `/operator/departments/${department.id}` : '/operator/departments', {
        method: department ? 'PATCH' : 'POST', body, csrfToken,
      }),
    onSuccess: onSaved,
  });
  const { ref, ...nameField } = register('name');

  return (
    <Dialog open onClose={mutation.isPending ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="department-title">
      <form noValidate onSubmit={handleSubmit((values) => mutation.mutate(values))}>
        <DialogTitle id="department-title">{department ? '부서 편집' : '부서 추가'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}
            <TextField {...nameField} inputRef={ref} id="department-name" label="부서 이름" required autoFocus
              error={Boolean(errors.name)} helperText={errors.name?.message} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={mutation.isPending}>취소</Button>
          <Button type="submit" variant="contained" disabled={mutation.isPending}>저장</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

type EmployeeInput = z.input<typeof updateEmployeeSchema>;
type EmployeeValues = z.output<typeof updateEmployeeSchema>;

export function EmployeeDialog({
  employee, departments, csrfToken, onClose, onSaved,
}: DialogProps & { employee?: Employee; departments: Department[] }) {
  const { register, control, handleSubmit, setError, watch, formState: { errors } } = useForm<EmployeeInput, unknown, EmployeeValues>({
    resolver: zodResolver(updateEmployeeSchema),
    defaultValues: {
      name: employee?.name ?? '', email: employee?.email ?? '', departmentId: employee?.departmentId ?? departments[0]?.id ?? 0,
      role: employee?.role ?? 'employee', active: employee?.active ?? true, canPurchase: employee?.canPurchase ?? false, password: '',
    },
  });
  const mutation = useMutation({
    mutationFn: (body: EmployeeValues) =>
      apiRequest(employee ? `/operator/employees/${employee.id}` : '/operator/employees', {
        method: employee ? 'PATCH' : 'POST', body, csrfToken,
      }),
    onSuccess: onSaved,
  });

  const { ref: nameRef, ...nameField } = register('name');
  const { ref: emailRef, ...emailField } = register('email');
  const { ref: passwordRef, ...passwordField } = register('password');

  return (
    <Dialog open onClose={mutation.isPending ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="employee-title">
      <form noValidate onSubmit={handleSubmit((values) => {
        if (!employee && !values.password) {
          setError('password', { message: '비밀번호를 입력해 주세요.' }, { shouldFocus: true });
          return;
        }
        mutation.mutate({ ...values, canPurchase: values.role === 'operator' && Boolean(values.canPurchase) });
      })}>
        <DialogTitle id="employee-title">{employee ? '직원 계정 편집' : '직원 계정 추가'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {mutation.isError && <Alert severity="error">{errorMessage(mutation.error)}</Alert>}
            <TextField {...nameField} inputRef={nameRef} id="employee-name" label="이름" required autoFocus
              error={Boolean(errors.name)} helperText={errors.name?.message} />
            <TextField {...emailField} inputRef={emailRef} id="employee-email" label="이메일" type="email" required
              error={Boolean(errors.email)} helperText={errors.email?.message} />
            <Controller name="departmentId" control={control} render={({ field: { ref, onChange, ...field } }) => (
              <TextField {...field} inputRef={ref} id="employee-department" label="부서" select required
                onChange={(event) => onChange(Number(event.target.value))}
                error={Boolean(errors.departmentId)} helperText={errors.departmentId?.message}>
                {departments.map((department) => (
                  <MenuItem value={department.id} key={department.id}>{department.name}</MenuItem>
                ))}
              </TextField>
            )} />
            <Controller name="role" control={control} render={({ field: { ref, ...field } }) => (
              <TextField {...field} inputRef={ref} id="employee-role" label="역할" select required
                error={Boolean(errors.role)} helperText={errors.role?.message}>
                {roleSchema.options.map((role) => <MenuItem value={role} key={role}>{roleLabels[role]}</MenuItem>)}
              </TextField>
            )} />
            <TextField {...passwordField} inputRef={passwordRef} id="employee-password" label="비밀번호" type="password"
              autoComplete="new-password" required={!employee} error={Boolean(errors.password)}
              helperText={errors.password?.message ?? (employee ? '비워 두면 기존 비밀번호를 유지합니다.' : '12자 이상 입력해 주세요.')} />
            {watch('role') === 'operator' && (
              <Controller name="canPurchase" control={control} render={({ field: { ref, value, onChange, ...field } }) => (
                <FormControlLabel label="구매 처리 권한" control={
                  <Checkbox {...field} slotProps={{ input: { ref } }} checked={Boolean(value)}
                    onChange={(_event, checked) => onChange(checked)} />
                } />
              )} />
            )}
            <Controller name="active" control={control} render={({ field: { ref, value, onChange, ...field } }) => (
              <FormControlLabel label="계정 활성화" control={
                <Checkbox {...field} slotProps={{ input: { ref } }} checked={value}
                  onChange={(_event, checked) => onChange(checked)} />
              } />
            )} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={mutation.isPending}>취소</Button>
          <Button type="submit" variant="contained" disabled={mutation.isPending}>저장</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
