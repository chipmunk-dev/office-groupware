import type { ReactNode } from 'react';
import type { Role } from '@groupware/contracts';
import { Alert, Button, Typography } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, NavLink, useNavigate } from 'react-router';
import { apiRequest, errorMessage, roleLabels, sessionKey, useSession } from './api';

const mainLinks = [
  { to: '/', label: '홈', icon: 'home' },
  { to: '/purchases', label: '비품 구매', icon: 'document' },
  { to: '/leave', label: '휴가', icon: 'calendar' },
  { to: '/notices', label: '공지', icon: 'notice' },
];

function Brand() {
  return (
    <Link to="/" className="workspace-brand">
      <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
      <span>사내 그룹웨어</span>
    </Link>
  );
}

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
  if (!user) {
    return (
      <header className="public-header">
        <nav className="public-nav" aria-label="주 메뉴">
          <Brand />
          {!session.isPending && <Button component={Link} to="/login" variant="outlined">로그인</Button>}
        </nav>
      </header>
    );
  }

  const links = [
    ...mainLinks,
    ...(user.role === 'manager' ? [{ to: '/team', label: '내 부서', icon: 'people' }] : []),
    ...(user.role === 'operator' && session.data?.managementEnabled
      ? [{ to: '/organization', label: '조직 관리', icon: 'people' }] : []),
  ];
  const roleLabel = user.role === 'operator' && session.data?.demoLoginEnabled ? '구매 담당자' : roleLabels[user.role];

  return (
    <aside className="workspace-sidebar">
      <Brand />
      <nav className="sidebar-links" aria-label="주 메뉴">
        {links.map(({ to, label, icon }) => (
          <NavLink key={to} to={to} end={to === '/'}>
            <span aria-hidden="true" className={`nav-icon icon-${icon}`} />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-account">
        <div className="account-person">
          <span className="account-avatar" aria-hidden="true">{user.name.slice(0, 1)}</span>
          <div>
            <strong>{user.name}</strong>
            <span>{roleLabel}</span>
          </div>
        </div>
        <Button className="logout-button" onClick={() => logout.mutate()} disabled={logout.isPending}>로그아웃</Button>
      </div>
      {logout.isError && <Alert className="sidebar-error" severity="error">{errorMessage(logout.error)}</Alert>}
    </aside>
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
