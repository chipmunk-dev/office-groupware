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
import { PurchaseFlow } from '../WorkspaceUi';

type DemoLogin = z.output<typeof demoLoginSchema>;

const demoChoices: Array<{ account: DemoLogin['account']; label: string; description: string; icon: string }> = [
  { account: 'employee', label: '직원으로 체험하기', description: '비품 구매와 휴가를 신청합니다.', icon: 'document' },
  { account: 'manager', label: '팀장으로 체험하기', description: '팀원의 신청을 승인하거나 반려합니다.', icon: 'people' },
  { account: 'buyer', label: '구매 담당자로 체험하기', description: '승인된 비품의 구매 결과를 기록합니다.', icon: 'calendar' },
];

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
    <div className="login-layout">
      <Paper component="section" variant="outlined" className="login-card">
        <Stack spacing={2.5}>
          <div>
            <Typography variant="h4" component="h1">{session.data?.demoLoginEnabled ? '데모 로그인' : '로그인'}</Typography>
            <Typography color="text.secondary" sx={{ mt: 0.75 }}>
              {session.data?.demoLoginEnabled ? '체험할 역할을 선택하면 바로 입장합니다.' : '회사 계정으로 로그인하세요.'}
            </Typography>
          </div>
          {session.isPending && <Typography role="status">로그인 상태를 확인하는 중</Typography>}
          {session.isError && <Alert severity="error">{errorMessage(session.error)}</Alert>}
          {login.isError && <Alert severity="error">{errorMessage(login.error)}</Alert>}
          {session.data?.demoLoginEnabled ? (
            <Stack spacing={1.25}>
              {demoChoices.map(({ account, label, description, icon }) => (
                <Button key={account} variant="outlined" className="login-choice" disabled={disabled}
                  aria-label={label} aria-describedby={`demo-${account}`} onClick={() => login.mutate({ account })}>
                  <span className={`feature-icon icon-${icon}`} aria-hidden="true" />
                  <span className="choice-label"><strong>{label}</strong><small id={`demo-${account}`}>{description}</small></span>
                  <span className="choice-arrow" aria-hidden="true">→</span>
                </Button>
              ))}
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
      <section className="login-guide">
        <Typography component="h2" variant="h6">비품 구매 진행 순서</Typography>
        <PurchaseFlow />
        {session.data?.demoLoginEnabled && <p>같은 신청을 이어가려면 로그아웃 후 다음 역할로 다시 들어오세요.</p>}
      </section>
    </div>
  );
}
