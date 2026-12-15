import { AppBar, Box, Button, Container, Paper, Stack, Toolbar, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router';
import { WorkSummary } from './WorkSummary';
import { AccountNavigation, RequireAccount } from './accounts/AccountNavigation';

const Notices = lazy(() => import('./WorkPages').then(({ Notices }) => ({ default: Notices })));
const LeaveDetail = lazy(() => import('./leave/LeavePages').then(({ LeaveDetail }) => ({ default: LeaveDetail })));
const LeaveList = lazy(() => import('./leave/LeavePages').then(({ LeaveList }) => ({ default: LeaveList })));
const NewLeave = lazy(() => import('./leave/LeavePages').then(({ NewLeave }) => ({ default: NewLeave })));
const LeaveBalances = lazy(() => import('./leave/LeaveOperations').then(({ LeaveBalances }) => ({ default: LeaveBalances })));
const LeaveCalendar = lazy(() => import('./leave/LeaveOperations').then(({ LeaveCalendar }) => ({ default: LeaveCalendar })));
const PurchaseList = lazy(() => import('./purchases/PurchasePages').then(({ PurchaseList }) => ({ default: PurchaseList })));
const NewPurchase = lazy(() => import('./purchases/PurchasePages').then(({ NewPurchase }) => ({ default: NewPurchase })));
const PurchaseDetail = lazy(() => import('./purchases/PurchasePages').then(({ PurchaseDetail }) => ({ default: PurchaseDetail })));

const purchasePreviewPath = '/requests/purchase/new';
const PurchasePreview = lazy(() => import('./PurchasePreview'));
const LoginPage = lazy(() => import('./accounts/LoginPage').then(({ LoginPage }) => ({ default: LoginPage })));
const TeamPage = lazy(() => import('./accounts/TeamPage').then(({ TeamPage }) => ({ default: TeamPage })));
const OrganizationPage = lazy(() => import('./accounts/OrganizationPage').then(({ OrganizationPage }) => ({ default: OrganizationPage })));

async function checkHealth(signal: AbortSignal) {
  const response = await fetch('/api/healthz', { signal });
  if (!response.ok) throw new Error('서버 상태를 확인할 수 없습니다.');
  return true;
}

function Home() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => checkHealth(signal),
    retry: false,
  });

  return (
    <Paper variant="outlined" sx={{ p: { xs: 3, sm: 5 } }}>
      <Stack spacing={3} alignItems="flex-start">
        <Typography variant="h4" component="h1">사내 그룹웨어</Typography>
        <Typography role="status" color={health.isError ? 'error' : 'text.secondary'}>
          {health.isPending ? '서버 상태 확인 중' : health.isError ? '서버 연결 오류' : '서버 연결 정상'}
        </Typography>
        <WorkSummary />
        <Button component={Link} to={purchasePreviewPath} variant="contained">
          비품 구매 신청서 미리보기
        </Button>
      </Stack>
    </Paper>
  );
}

function PageNotFound() {
  return (
    <Stack spacing={2} alignItems="flex-start">
      <Typography variant="h4" component="h1">페이지를 찾을 수 없습니다</Typography>
      <Button component={Link} to="/">홈으로</Button>
    </Stack>
  );
}

export function App() {
  return (
    <>
      <AppBar position="static" color="inherit" elevation={0}>
        <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Container maxWidth="md">
            <Toolbar component="nav" disableGutters aria-label="주 메뉴">
              <AccountNavigation />
            </Toolbar>
          </Container>
        </Box>
      </AppBar>
      <Container component="main" maxWidth="md" sx={{ py: { xs: 3, sm: 6 } }}>
        <Suspense fallback={<Typography role="status">화면을 불러오는 중</Typography>}>
          <Routes>
            <Route index element={<Home />} />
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
    </>
  );
}
