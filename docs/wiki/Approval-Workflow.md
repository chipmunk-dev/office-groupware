# 결재 상태도

```mermaid
stateDiagram-v2
  state "임시저장" as Draft
  state "대기" as Pending
  state "반려" as Rejected
  state "승인" as Approved
  state "휴가 취소" as Cancelled
  [*] --> Draft
  Draft --> Pending: 결재 요청
  Pending --> Draft: 회수
  Pending --> Rejected: 사유를 기록해 반려
  Rejected --> Pending: 재신청
  Pending --> Approved: 지정 결재자 승인
  Approved --> Cancelled: 휴가 시작 전 운영 담당자 취소
```

**비품 구매**는 승인 후 구매 권한을 가진 운영 담당자가 구매일과 실제 금액을 기록합니다. 구매 완료 후에도 결재 상태는 승인입니다.

**휴가**는 한국 날짜 기준 평일을 계산하고 승인 시 잔액을 차감합니다. 시작 전 취소는 차감된 일수를 정확히 한 번 복구합니다. 승인된 휴가는 소속 부서의 팀 일정에 표시됩니다.

버전이 달라진 문서에는 이전 화면에서 보낸 처리 요청을 적용하지 않습니다. 반려 사유와 처리 기록은 회수·재신청 후에도 남습니다.
