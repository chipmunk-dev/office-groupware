import { Button, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useSession } from './accounts/api';
import { WorkSummary } from './WorkSummary';
import { PurchaseFlow } from './WorkspaceUi';

export const purchasePreviewPath = '/requests/purchase/new';

async function checkHealth(signal: AbortSignal) {
  const response = await fetch('/api/healthz', { signal });
  if (!response.ok) throw new Error('서버 상태를 확인할 수 없습니다.');
  return true;
}

const features = [
  { title: '비품 구매', description: '신청부터 결재, 실제 구매 완료까지 한 문서에서 추적합니다.', icon: 'document' },
  { title: '휴가와 팀 일정', description: '휴가 일수를 확인하고, 승인된 팀원 일정을 살펴봅니다.', icon: 'calendar' },
  { title: '회사와 부서 공지', description: '전사 공지와 소속 부서에 공개된 공지를 한곳에서 읽습니다.', icon: 'notice' },
];

export function HomePage() {
  const session = useSession();
  const health = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => checkHealth(signal),
    enabled: !session.data?.user,
    retry: false,
  });

  if (session.data?.user) return <WorkSummary />;

  return (
    <div className="public-home">
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-intro">
          <div className="system-status" role="status" data-error={health.isError || undefined}>
            <span aria-hidden="true" />
            {health.isPending ? '서버 상태 확인 중' : health.isError ? '서버 연결 오류' : '서버 연결 정상'}
          </div>
          <h1 id="landing-title">사내 그룹웨어</h1>
          <p className="landing-lead">구매 요청과 휴가 신청,<br className="landing-line-break" /> 결재부터 후속 처리까지.</p>
          <div className="landing-actions">
            <Button component={Link} to="/login" variant="contained" className="landing-primary">
              {session.data?.demoLoginEnabled ? '데모 시작하기' : '업무 시작하기'} <span aria-hidden="true">→</span>
            </Button>
            <Button component={Link} to={purchasePreviewPath} variant="outlined" className="landing-secondary">
              비품 구매 신청서 미리보기
            </Button>
          </div>
        </div>
        <div className="landing-flow">
          <Typography component="h2" variant="h6">비품 구매는 이렇게 진행됩니다</Typography>
          <PurchaseFlow />
        </div>
      </section>

      <section className="public-features" aria-labelledby="features-title">
        <Typography component="h2" variant="h6" id="features-title">그룹웨어에서 할 수 있는 일</Typography>
        <div className="feature-grid">
          {features.map(({ title, description, icon }) => (
            <article key={title} className="feature-card">
              <span aria-hidden="true" className={"feature-icon icon-" + icon} />
              <div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
