import { AppBar, Box, Button, Container, Paper, Stack, Toolbar, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router';

const purchasePreviewPath = '/requests/purchase/new';
const PurchasePreview = lazy(() => import('./PurchasePreview'));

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
              <Button component={Link} to="/" color="primary">홈</Button>
            </Toolbar>
          </Container>
        </Box>
      </AppBar>
      <Container component="main" maxWidth="md" sx={{ py: { xs: 3, sm: 6 } }}>
        <Suspense fallback={<Typography role="status">화면을 불러오는 중</Typography>}>
          <Routes>
            <Route index element={<Home />} />
            <Route path={purchasePreviewPath} element={<PurchasePreview />} />
            <Route path="*" element={<PageNotFound />} />
          </Routes>
        </Suspense>
      </Container>
    </>
  );
}
