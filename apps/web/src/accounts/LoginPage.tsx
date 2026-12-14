import { Alert, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { Navigate, useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@groupware/contracts';
import type { z } from 'zod';
import { apiRequest, errorMessage, sessionKey, useSession } from './api';
import type { AuthSession } from './api';

export function LoginPage() {
  const session = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { register, handleSubmit, formState: { errors } } = useForm<z.input<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const login = useMutation({
    mutationFn: (body: z.output<typeof loginSchema>) =>
      apiRequest<AuthSession>('/auth/login', { method: 'POST', body, csrfToken: session.data?.csrfToken }),
    onSuccess: (data) => {
      queryClient.setQueryData(sessionKey, data);
      void navigate('/', { replace: true });
    },
  });

  const { ref: emailRef, ...emailField } = register('email');
  const { ref: passwordRef, ...passwordField } = register('password');
  if (session.data?.user) return <Navigate to="/" replace />;

  return (
    <Paper variant="outlined" sx={{ p: { xs: 3, sm: 5 }, maxWidth: 480, mx: 'auto' }}>
      <Stack component="form" spacing={2.5} noValidate onSubmit={handleSubmit((values) => login.mutate(values))}>
        <Typography variant="h4" component="h1">로그인</Typography>
        {session.isError && <Alert severity="error">{errorMessage(session.error)}</Alert>}
        {login.isError && <Alert severity="error">{errorMessage(login.error)}</Alert>}
        <TextField {...emailField} inputRef={emailRef} id="login-email" label="이메일" type="email"
          autoComplete="username" error={Boolean(errors.email)} helperText={errors.email?.message} required />
        <TextField {...passwordField} inputRef={passwordRef} id="login-password" label="비밀번호" type="password"
          autoComplete="current-password" error={Boolean(errors.password)} helperText={errors.password?.message} required />
        <Button type="submit" variant="contained" disabled={!session.data || login.isPending}>
          로그인
        </Button>
      </Stack>
    </Paper>
  );
}
