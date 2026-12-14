import { Alert, Button, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { apiRequest, errorMessage, useSession } from './accounts/api';

type Work = {
  myPurchases: number; myLeave: number; leaveDays: number;
  pendingApprovals: number | null; pendingPurchases: number | null;
};
export function WorkSummary() {
  const session = useSession();
  const work = useQuery({
    queryKey: ['account-data', session.data?.user?.id, 'work'],
    queryFn: ({ signal }) => apiRequest<Work>('/work', { signal }),
    enabled: Boolean(session.data?.user), retry: false,
  });
  if (!session.data?.user) return null;
  if (work.isError) return <Alert severity="error">{errorMessage(work.error)}</Alert>;
  if (!work.data) return <Typography>내 업무를 불러오는 중</Typography>;

  return (
    <Stack spacing={1} sx={{ width: '100%' }}>
      <Typography component="h2" variant="h6">내 업무</Typography>
      <Typography>잔여 휴가 {work.data.leaveDays}일</Typography>
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button component={Link} to="/purchases?view=mine" variant="outlined">내 구매 신청 {work.data.myPurchases}건</Button>
        <Button component={Link} to="/leave?view=mine" variant="outlined">내 휴가 신청 {work.data.myLeave}건</Button>
        {work.data.pendingApprovals !== null && <>
          <Typography sx={{ alignSelf: 'center' }}>결재 대기 {work.data.pendingApprovals}건</Typography>
          <Button component={Link} to="/purchases?view=approvals">구매 결재</Button>
          <Button component={Link} to="/leave?view=approvals">휴가 결재</Button>
        </>}
        {work.data.pendingPurchases !== null &&
          <Button component={Link} to="/purchases?view=fulfillment" variant="outlined">구매 처리 대기 {work.data.pendingPurchases}건</Button>}
      </Stack>
    </Stack>
  );
}
