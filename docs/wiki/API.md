# API 명세

API는 `/api` 아래에서 JSON을 반환합니다. 서버 확인은 `GET /healthz`입니다. 로그인, 로그아웃, 공지를 포함한 보호된 변경 요청은 세션의 `X-CSRF-Token`이 필요합니다.

| 경로 | 메서드 | 기능 |
| --- | --- | --- |
| `/api/auth/session` | GET | 사용자, 세션 CSRF 토큰, 체험 로그인 활성 여부 |
| `/api/auth/login`, `/api/auth/logout` | POST | 로그인 및 로그아웃 |
| `/api/auth/demo-login` | POST | 데모 모드에서만 `account` 값 `employee`, `manager`, `buyer`로 지정된 활성 가상 계정에 로그인. 세션과 CSRF 토큰 교체 |
| `/api/me`, `/api/team`, `/api/work` | GET | 계정, 팀 구성원, 업무 요약 |
| `/api/operator/departments`, `/api/operator/employees` | GET, POST | 조직 조회·생성 |
| `/api/operator/departments/:id`, `/api/operator/employees/:id` | PATCH | 조직 변경 |
| `/api/purchases`, `/api/leave` | GET, POST | 목록 및 임시저장 |
| `/api/purchases/:id`, `/api/leave/:id` | GET, PATCH | 상세와 이력 조회, 버전 포함 수정 |
| `/api/purchases/:id/actions`, `/api/leave/:id/actions` | POST | 버전을 포함한 상태 변경 |
| `/api/leave/calendar`, `/api/leave/balances` | GET | 팀 일정 및 운영 담당자용 잔액 |
| `/api/leave/grants` | POST | 운영 담당자용 일수 부여 |
| `/api/notices` | GET, POST | 공개 범위별 조회 및 게시 |

오류는 `{ "error": { "code": "...", "message": "..." } }` 형식입니다. 400은 입력 오류, 401은 로그인 필요, 403은 권한 또는 CSRF 오류, 404는 없거나 접근할 수 없는 문서, 409는 버전 또는 업무 상태 충돌입니다.

필드와 상태 변경 값은 저장소의 [구매 API](https://github.com/chipmunk-dev/office-groupware/blob/main/docs/purchase-approvals.md#api-명세)와 [휴가·공지 API](https://github.com/chipmunk-dev/office-groupware/blob/main/docs/leave-work-and-notices.md#api)를 참고합니다.
