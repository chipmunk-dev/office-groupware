import type { ReactNode } from 'react';
import { Stack, Typography } from '@mui/material';

export function PageHeading({ title, description, action }: {
  title: string; description?: string; action?: ReactNode;
}) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between"
      alignItems={{ xs: 'flex-start', sm: 'center' }} gap={2}>
      <Stack spacing={0.5} sx={{ minWidth: 0 }}>
        <Typography component="h1" variant="h4" sx={{ overflowWrap: 'anywhere' }}>{title}</Typography>
        {description && <Typography color="text.secondary">{description}</Typography>}
      </Stack>
      {action}
    </Stack>
  );
}

const steps = [
  { title: '구매 신청', description: '직원이 필요한 품목과 예상 금액을 작성합니다.' },
  { title: '팀장 결재', description: '팀장이 신청 내용을 확인하고 승인하거나 반려합니다.' },
  { title: '구매 처리', description: '구매 담당자가 실제 구매일과 금액을 기록합니다.' },
];

export function PurchaseFlow({ current, completedThrough = -1 }: { current?: number; completedThrough?: number }) {
  return (
    <ol className="purchase-flow">
      {steps.map(({ title, description }, index) => (
        <li key={title} aria-current={current === index ? 'step' : undefined}
          className={index <= completedThrough ? 'flow-step-complete' : undefined}>
          <span className="flow-marker" aria-hidden="true">{index <= completedThrough ? '✓' : index + 1}</span>
          <div>
            <strong>{title}</strong>
            <p>{description}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
