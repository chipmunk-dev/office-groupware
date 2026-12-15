# 로그인과 조직 권한

직원, 팀장, 운영 담당자는 모두 직원 계정입니다. 모든 계정은 한 부서에 속합니다. 운영 담당자가 부서를 추가하고 직원 계정의 소속, 역할, 이메일, 이름, 비밀번호, 활성 상태를 관리합니다. 부서를 먼저 만들 수 있고, 팀장을 지정하면 DB가 한 부서에 팀장이 두 명 생기는 것을 막습니다. 팀장 계정을 교체할 때는 현재 팀장의 역할이나 소속을 먼저 변경합니다.

## 권한표

| 화면 또는 작업 | 로그인 전 | 직원 | 팀장 | 운영 담당자 |
| --- | --- | --- | --- | --- |
| 홈 및 비품 구매 입력 미리보기 | 허용 | 허용 | 허용 | 허용 |
| 로그인 상태와 세션 토큰 확인 | 허용 | 허용 | 허용 | 허용 |
| 내 계정 조회 | 401 | 본인 | 본인 | 본인 |
| 내 부서와 활성 구성원 조회 | 401 | 403 | 소속 부서 | 403 |
| 부서 목록과 직원 계정 목록 조회 | 401 | 403 | 403 | 전사 |
| 부서 추가·이름 변경 | 401 | 403 | 403 | 허용 |
| 계정 생성·편집·비활성화·재활성화 | 401 | 403 | 403 | 허용 |
| 팀 휴가 일정 | 401 | 소속 부서 | 소속 부서 | 소속 부서 |
| 휴가 일수 부여와 시작 전 취소 | 401 | 403 | 403 | 허용 |
| 공지 조회 | 401 | 전사·소속 부서 | 전사·소속 부서 | 전사·소속 부서 |
| 공지 게시 | 401 | 403 | 403 | 전사·지정 부서 |

로그인 전에도 홈과 구매 입력 미리보기를 사용할 수 있습니다. 구매 신청서 저장과 처리는 로그인과 [문서별 권한](purchase-approvals.md#권한과-이력)을 확인합니다. 조직 관리와 팀 화면은 로그인한 역할로 구분합니다. Express는 보호된 API 요청마다 계정 상태와 역할을 조회합니다.

## 조직 ERD

```mermaid
erDiagram
  DEPARTMENTS ||--o{ EMPLOYEES : "소속"
  DEPARTMENTS {
    integer id PK
    text name UK
    timestamptz created_at
  }
  EMPLOYEES {
    integer id PK
    integer department_id FK
    text email UK
    text name
    text password_hash
    text role
    boolean active
    integer session_version
    timestamptz created_at
  }
  GROUPWARE_SESSIONS {
    varchar sid PK
    json sess
    timestamp expire
  }
```

`groupware_sessions`는 PostgreSQL 세션 저장소입니다. 로그인한 세션은 JSON에 계정 ID를 저장합니다. 로그인 전 세션도 CSRF 토큰 저장에 쓰이므로 직원 테이블과 물리적 외래 키를 연결하지 않습니다.

## 세션과 계정 변경

- 비밀번호는 무작위 솔트를 사용하는 Node.js scrypt 해시로 저장합니다.
- 로그인할 때 세션 ID와 CSRF 토큰을 교체합니다. 브라우저는 `GET /api/auth/session`에서 받은 토큰을 로그인, 로그아웃, 조직 변경 요청의 `X-CSRF-Token` 헤더에 보냅니다.
- 세션 쿠키는 8시간 동안 유효하며 `HttpOnly`, `SameSite=Lax`를 사용합니다. 배포 환경에서는 `Secure`도 적용합니다.
- 계정의 활성 상태, 역할, 부서, 이메일, 구매 권한 또는 비밀번호가 바뀌면 세션 버전을 증가시킵니다. 이후 이전 버전의 세션은 거부합니다. 다시 활성화한 뒤에도 이전 쿠키로 로그인할 수 없습니다.
- 활성 운영 담당자가 적어도 한 명 남도록 합니다. 운영 담당자 변경은 DB 트랜잭션에서 직렬화하여 동시 요청에도 이 규칙을 적용합니다.

세션 교체와 토큰 검증의 참고 자료는 [Express 세션 문서](https://expressjs.com/en/resources/middleware/session/)와 [OWASP CSRF 가이드](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)입니다.

## API 경로

| 메서드 | 경로 | 기능 |
| --- | --- | --- |
| GET | `/api/auth/session` | 현재 계정 정보, CSRF 토큰, 체험 로그인 활성 여부 |
| POST | `/api/auth/login` | 자격 증명 검증 및 로그인 |
| POST | `/api/auth/demo-login` | 데모 모드에서 가상 직원·팀장·구매 담당자 중 선택한 활성 계정으로 로그인 |
| POST | `/api/auth/logout` | 세션 삭제와 쿠키 만료 |
| GET | `/api/me` | 로그인한 계정 조회 |
| GET | `/api/team` | 팀장의 소속 부서와 활성 구성원 조회 |
| GET, POST | `/api/operator/departments` | 부서 목록과 추가 |
| PATCH | `/api/operator/departments/:id` | 부서 이름 변경 |
| GET, POST | `/api/operator/employees` | 직원 목록과 계정 생성 |
| PATCH | `/api/operator/employees/:id` | 직원 계정 편집 |

로그인 실패는 이메일, 비밀번호, 비활성 상태에 같은 401 응답을 사용합니다. 부서 이름 및 계정 이메일 중복, 두 번째 팀장 지정, 마지막 운영 담당자의 권한 해제는 409로 반환합니다. 직원 목록과 팀 목록에는 비밀번호 해시와 세션 버전을 포함하지 않습니다.

공개 데모 로그인은 서버에 지정된 가상 계정 3개에 한해 활성 상태, 역할, 구매 권한을 확인합니다. 일반 로그인과 같은 CSRF 검사와 세션 교체를 적용합니다. 데모 모드의 구매 담당자는 구매 완료를 처리할 수 있고, 조직 관리, 휴가 부여·취소, 공지 게시에는 접근할 수 없습니다.
