import type { ReactNode } from 'react';
import type { Role } from '@groupware/contracts';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate } from 'react-router';
import { apiRequest, errorMessage, roleLabels, sessionKey, useSession } from './api';

export function AccountNavigation() {
  const session = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const logout = useMutation({
    mutationFn: () => apiRequest<void>('/auth/logout', { method: 'POST', csrfToken: session.data?.csrfToken }),
    onSuccess: async () => {
      await queryClient.resetQueries({ queryKey: sessionKey });
      queryClient.removeQueries({ queryKey: ['account-data'] });
      void navigate('/login', { replace: true });
    },
    onError: () => { void queryClient.invalidateQueries({ queryKey: sessionKey }); },
  });

  const user = session.data?.user;
  return (
    <Stack direction="row" alignItems="center" flexWrap="wrap" gap={0.5} sx={{ width: '100%', py: 1 }}>
      <Button component={Link} to="/">홈</Button>
      {user && <Button component={Link} to="/purchases">비품 구매</Button>}
      {user && <Button component={Link} to="/leave" color="primary">휴가</Button>}
      {user && <Button component={Link} to="/notices" color="primary">공지</Button>}
      {user?.role === 'manager' && <Button component={Link} to="/team">내 부서</Button>}
      {user?.role === 'operator' && session.data?.managementEnabled && <Button component={Link} to="/organization">조직 관리</Button>}
      {user && <Typography color="text.secondary" variant="body2" sx={{ ml: 'auto', px: 1 }}>{user.name} · {roleLabels[user.role]}</Typography>}
      {user ? (
        <Button onClick={() => logout.mutate()} disabled={logout.isPending}>로그아웃</Button>
      ) : (
        <Button component={Link} to="/login" sx={{ ml: 'auto' }}>로그인</Button>
      )}
      {logout.isError && <Alert severity="error" sx={{ width: '100%' }}>{errorMessage(logout.error)}</Alert>}
    </Stack>
  );
}

export function RequireAccount({ role, management, children }: { role?: Role; management?: boolean; children: ReactNode }) {
  const session = useSession();
  if (session.isPending) return <Typography role="status">로그인 상태를 확인하는 중</Typography>;
  if (session.isError) return <Alert severity="error">{errorMessage(session.error)}</Alert>;
  if (!session.data.user) return <Navigate to="/login" replace />;
  if (management && !session.data.managementEnabled) return <Alert severity="info">공개 데모에서는 관리 기능을 사용할 수 없습니다.</Alert>;
  if (role && session.data.user.role !== role) return <Alert severity="error">이 화면을 볼 권한이 없습니다.</Alert>;
  return children;
}
