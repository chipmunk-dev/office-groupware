import { Alert, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { Navigate, useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@groupware/contracts';
import type { demoLoginSchema } from '@groupware/contracts';
import type { z } from 'zod';
import { apiRequest, errorMessage, sessionKey, useSession } from './api';
import type { AuthSession } from './api';

type DemoLogin = z.output<typeof demoLoginSchema>;

export function LoginPage() {
  const session = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { register, handleSubmit, formState: { errors } } = useForm<z.input<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const login = useMutation({
    mutationFn: (body: z.output<typeof loginSchema> | DemoLogin) =>
      apiRequest<AuthSession>('account' in body ? '/auth/demo-login' : '/auth/login', {
        method: 'POST', body, csrfToken: session.data?.csrfToken,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(sessionKey, data);
      void navigate('/', { replace: true });
    },
  });

  const { ref: emailRef, ...emailField } = register('email');
  const { ref: passwordRef, ...passwordField } = register('password');
  const disabled = !session.data || login.isPending;
  if (session.data?.user) return <Navigate to="/" replace />;

  return (
    <Paper variant="outlined" sx={{ p: { xs: 3, sm: 5 }, maxWidth: 480, mx: 'auto' }}>
      <Stack spacing={2.5}>
        <Typography variant="h4" component="h1">로그인</Typography>
        {session.isPending && <Typography role="status">로그인 상태를 확인하는 중</Typography>}
        {session.isError && <Alert severity="error">{errorMessage(session.error)}</Alert>}
        {login.isError && <Alert severity="error">{errorMessage(login.error)}</Alert>}
        {session.data?.demoLoginEnabled ? (
          <Stack spacing={1.5}>
            <Button variant="contained" disabled={disabled} onClick={() => login.mutate({ account: 'employee' })}>
              직원으로 체험하기
            </Button>
            <Button variant="outlined" disabled={disabled} onClick={() => login.mutate({ account: 'manager' })}>
              팀장으로 체험하기
            </Button>
            <Button variant="outlined" disabled={disabled} onClick={() => login.mutate({ account: 'buyer' })}>
              구매 담당자로 체험하기
            </Button>
          </Stack>
        ) : session.data && (
          <Stack component="form" spacing={2.5} noValidate onSubmit={handleSubmit((values) => login.mutate(values))}>
            <TextField {...emailField} inputRef={emailRef} id="login-email" label="이메일" type="email"
              autoComplete="username" error={Boolean(errors.email)} helperText={errors.email?.message} required />
            <TextField {...passwordField} inputRef={passwordRef} id="login-password" label="비밀번호" type="password"
              autoComplete="current-password" error={Boolean(errors.password)} helperText={errors.password?.message} required />
            <Button type="submit" variant="contained" disabled={disabled}>로그인</Button>
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}
