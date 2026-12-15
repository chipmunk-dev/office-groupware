import { Alert, Button, Paper, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { apiRequest, errorMessage, useSession } from './accounts/api';
import { PurchaseFlow } from './WorkspaceUi';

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
  const user = session.data?.user;
  if (!user) return null;

  const mainAction = user.role === 'manager'
    ? { to: '/purchases?view=approvals', label: '구매 결재 확인', description: '결재 대기 건에서 구매와 휴가 신청을 확인하세요.' }
    : work.data?.pendingPurchases != null
      ? { to: '/purchases?view=fulfillment', label: '구매 처리 확인', description: '승인된 신청의 실제 구매일과 금액을 기록하세요.' }
      : { to: '/purchases/new', label: '새 구매 신청', description: '비품이나 휴가를 신청하고 진행 상태를 확인하세요.' };
  const links = [
    user.role === 'manager'
      ? { to: '/leave?view=approvals', label: '휴가 결재', description: '팀원의 휴가 신청을 검토합니다.' }
      : { to: '/leave/new', label: '새 휴가 신청', description: '일정을 선택해 팀장에게 결재를 요청합니다.' },
    { to: '/leave/calendar', label: '팀 휴가 일정', description: '승인된 팀원 휴가를 월별로 확인합니다.' },
    { to: '/notices', label: '공지 확인', description: '회사와 소속 부서의 공지를 봅니다.' },
  ];
  const metrics = work.data && [
    { label: '내 구매 신청', value: work.data.myPurchases, unit: '건', to: '/purchases?view=mine' },
    { label: '내 휴가 신청', value: work.data.myLeave, unit: '건', to: '/leave?view=mine' },
    { label: '잔여 휴가', value: work.data.leaveDays, unit: '일' },
    ...(work.data.pendingApprovals === null ? [] : [
      { label: '결재 대기', value: work.data.pendingApprovals, unit: '건' },
    ]),
    ...(work.data.pendingPurchases === null ? [] : [
      { label: '구매 처리 대기', value: work.data.pendingPurchases, unit: '건', to: '/purchases?view=fulfillment' },
    ]),
  ];
  return (
    <div className="dashboard">
      <section className="dashboard-intro" aria-labelledby="dashboard-title">
        <div>
          <h1 id="dashboard-title">내 업무</h1>
          <p>{mainAction.description}</p>
        </div>
        <Button component={Link} to={mainAction.to} className="landing-primary" variant="contained">
          {mainAction.label} <span aria-hidden="true">→</span>
        </Button>
      </section>

      {work.isError && <Alert severity="error">{errorMessage(work.error)}</Alert>}
      {work.isPending && <Typography role="status">내 업무를 불러오는 중</Typography>}
      {metrics && (
        <div className="work-metrics">
          {metrics.map(({ label, value, unit, to }) => {
            const content = (
              <>
                <span>{label}</span>
                <strong>{value}<small>{unit}</small></strong>
              </>
            );
            return to ? (
              <Link key={label} to={to} className="metric-card">
                {content}
                <span className="metric-arrow" aria-hidden="true">↗</span>
              </Link>
            ) : (
              <div key={label} role="group" aria-label={label} className="metric-card">{content}</div>
            );
          })}
        </div>
      )}

      <div className="dashboard-columns">
        <Paper component="section" variant="outlined" className="dashboard-panel">
          <Typography component="h2" variant="h6">바로가기</Typography>
          <div className="work-links">
            {links.map(({ to, label, description }) => (
              <Link key={to} to={to} aria-label={label}>
                <div><strong>{label}</strong><span>{description}</span></div>
                <span aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
        </Paper>
        <Paper component="section" variant="outlined" className="dashboard-panel">
          <Typography component="h2" variant="h6">비품 구매 진행 순서</Typography>
          <PurchaseFlow />
        </Paper>
      </div>
    </div>
  );
}
