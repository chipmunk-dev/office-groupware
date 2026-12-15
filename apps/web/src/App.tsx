import { Button, Container, Stack, Typography } from '@mui/material';
import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Routes, useLocation, useNavigationType } from 'react-router';
import { HomePage, purchasePreviewPath } from './HomePage';
import { AccountNavigation, RequireAccount } from './accounts/AccountNavigation';
import { useSession } from './accounts/api';

const Notices = lazy(() => import('./WorkPages').then(({ Notices }) => ({ default: Notices })));
const LeaveDetail = lazy(() => import('./leave/LeavePages').then(({ LeaveDetail }) => ({ default: LeaveDetail })));
const LeaveList = lazy(() => import('./leave/LeavePages').then(({ LeaveList }) => ({ default: LeaveList })));
const NewLeave = lazy(() => import('./leave/LeavePages').then(({ NewLeave }) => ({ default: NewLeave })));
const LeaveBalances = lazy(() => import('./leave/LeaveOperations').then(({ LeaveBalances }) => ({ default: LeaveBalances })));
const LeaveCalendar = lazy(() => import('./leave/LeaveOperations').then(({ LeaveCalendar }) => ({ default: LeaveCalendar })));
const PurchaseList = lazy(() => import('./purchases/PurchasePages').then(({ PurchaseList }) => ({ default: PurchaseList })));
const NewPurchase = lazy(() => import('./purchases/PurchasePages').then(({ NewPurchase }) => ({ default: NewPurchase })));
const PurchaseDetail = lazy(() => import('./purchases/PurchasePages').then(({ PurchaseDetail }) => ({ default: PurchaseDetail })));

const PurchasePreview = lazy(() => import('./PurchasePreview'));
const LoginPage = lazy(() => import('./accounts/LoginPage').then(({ LoginPage }) => ({ default: LoginPage })));
const TeamPage = lazy(() => import('./accounts/TeamPage').then(({ TeamPage }) => ({ default: TeamPage })));
const OrganizationPage = lazy(() => import('./accounts/OrganizationPage').then(({ OrganizationPage }) => ({ default: OrganizationPage })));

function PageNotFound() {
  return (
    <Stack spacing={2} alignItems="flex-start">
      <Typography variant="h4" component="h1">페이지를 찾을 수 없습니다</Typography>
      <Button component={Link} to="/">홈으로</Button>
    </Stack>
  );
}

export function App() {
  const session = useSession();
  const signedIn = Boolean(session.data?.user);
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    if (navigationType !== 'POP') window.scrollTo(0, 0);
  }, [pathname, navigationType]);

  return (
    <div className={signedIn ? 'workspace signed-in' : 'workspace'}>
      <AccountNavigation />
      <Container component="main" maxWidth="lg" className="workspace-main">
        <Suspense fallback={<Typography role="status">화면을 불러오는 중</Typography>}>
          <Routes>
            <Route index element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/team" element={<RequireAccount role="manager"><TeamPage /></RequireAccount>} />
            <Route path="/organization" element={<RequireAccount role="operator" management><OrganizationPage /></RequireAccount>} />
            <Route path="/purchases" element={<RequireAccount><PurchaseList /></RequireAccount>} />
            <Route path="/purchases/new" element={<RequireAccount><NewPurchase /></RequireAccount>} />
            <Route path="/purchases/:id" element={<RequireAccount><PurchaseDetail /></RequireAccount>} />
            <Route path="/leave" element={<RequireAccount><LeaveList /></RequireAccount>} />
            <Route path="/leave/new" element={<RequireAccount><NewLeave /></RequireAccount>} />
            <Route path="/leave/calendar" element={<RequireAccount><LeaveCalendar /></RequireAccount>} />
            <Route path="/leave/balances" element={<RequireAccount role="operator" management><LeaveBalances /></RequireAccount>} />
            <Route path="/leave/:id" element={<RequireAccount><LeaveDetail /></RequireAccount>} />
            <Route path="/notices" element={<RequireAccount><Notices /></RequireAccount>} />
            <Route path={purchasePreviewPath} element={<PurchasePreview />} />
            <Route path="*" element={<PageNotFound />} />
          </Routes>
        </Suspense>
      </Container>
    </div>
  );
}
