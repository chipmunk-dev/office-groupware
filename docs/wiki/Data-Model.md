# 데이터 모델과 ERD

```mermaid
erDiagram
  DEPARTMENTS ||--o{ EMPLOYEES : "소속"
  EMPLOYEES ||--o{ APPROVAL_DOCUMENTS : "작성"
  DEPARTMENTS ||--o{ APPROVAL_DOCUMENTS : "결재 부서"
  APPROVAL_DOCUMENTS ||--o| PURCHASE_REQUESTS : "구매"
  APPROVAL_DOCUMENTS ||--o| LEAVE_REQUESTS : "휴가"
  APPROVAL_DOCUMENTS ||--o{ APPROVAL_EVENTS : "이력"
  PURCHASE_REQUESTS ||--o| PURCHASE_FULFILLMENTS : "구매 완료"
  EMPLOYEES ||--o| LEAVE_BALANCES : "잔여 일수"
  LEAVE_BALANCES ||--o{ LEAVE_LEDGER : "변동"
  LEAVE_REQUESTS |o--o{ LEAVE_LEDGER : "승인·취소"
  EMPLOYEES ||--o{ NOTICES : "게시"
  DEPARTMENTS |o--o{ NOTICES : "공개 범위"
```

- 결재 문서의 `kind`로 구매와 휴가를 구분합니다. 결재자와 작성자는 같은 사람이 될 수 없습니다.
- `approval_events`는 문서와 버전을 복합 키로 사용합니다. 결재 상태 변경 및 처리자를 추적합니다.
- `purchase_fulfillments`는 문서당 한 건을 허용합니다.
- `leave_ledger`는 승인 차감과 취소 복구를 각각 문서당 한 번만 기록합니다. 부여는 특정 문서와 연결되지 않습니다.
- `notices.department_id`가 비어 있으면 전사 공지입니다.
- `groupware_sessions`는 세션 ID, JSON 값, 만료일을 저장합니다. 로그인 전 세션도 저장할 수 있어 직원 외래 키가 없습니다.
