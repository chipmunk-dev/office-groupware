# 사내 그룹웨어

**공개 데모** — [사내 그룹웨어 체험](https://office-groupware.onrender.com/) · [프로젝트 Wiki](https://github.com/chipmunk-dev/office-groupware/wiki)

Render 무료 서비스의 첫 접속은 약 1분이 걸릴 수 있습니다.

직원이 요청하고 팀장이 결재하면 운영 담당자가 후속 처리하는 소규모 회사용 그룹웨어입니다. 비품 구매를 첫 업무로 구현한 뒤 같은 결재 흐름에 휴가를 연결합니다.

공개 데모의 [로그인 화면](https://office-groupware.onrender.com/login)에서 역할 버튼을 누르면 바로 체험할 수 있습니다.

| 데모 역할 | 구매 업무 | 로그인 버튼 |
| --- | --- | --- |
| 직원 | 비품 구매 신청 | 직원으로 체험하기 |
| 팀장 | 신청 내용 검토 및 승인 | 팀장으로 체험하기 |
| 구매 담당자 | 실제 구매일과 금액을 기록하고 완료 처리 | 구매 담당자로 체험하기 |

**구매 시나리오**

1. 직원으로 들어가 **내 업무 → 새 구매 신청**에서 신청서를 작성합니다. 임시저장한 뒤 문서에서 **결재 요청**을 누릅니다.
2. 로그아웃하고 팀장으로 들어가 **구매 결재 확인**을 엽니다. 같은 신청의 내용과 예상 비용을 확인한 뒤 승인합니다.
3. 로그아웃하고 구매 담당자로 들어가 **구매 처리 확인**을 엽니다. 실제 구매일과 금액을 입력하고 구매 완료를 확정합니다.

## 현재 구현 범위

로그인과 로그아웃, 역할별 화면, 부서 및 직원 계정 관리를 제공합니다. 팀장은 소속 부서의 활성 구성원을 확인할 수 있습니다. 직원이 비품 구매를 신청하면 지정 팀장이 결재하고, 구매 권한을 가진 운영 담당자가 실제 구매일과 금액을 기록합니다. 휴가 승인 시 잔액을 차감하고, 승인된 휴가는 팀 일정에 표시합니다. 역할별 내 업무와 전사·부서 공지도 제공합니다.

## 로컬 실행

Docker 엔진에 접속할 수 있는 WSL 2 Ubuntu 등에서 Docker Compose와 Git을 사용합니다. Node.js 24와 npm은 앱 컨테이너에, PostgreSQL 18은 DB 컨테이너에 들어 있습니다.

```bash
cp -n .env.example .env
docker compose up --build --wait
```

- [홈 화면](http://localhost:3000/)
- [로그인](http://localhost:3000/login)
- [구매 신청서 미리보기](http://localhost:3000/requests/purchase/new)
- [헬스 체크](http://localhost:3000/healthz)

```bash
bash tests/e2e/verify-accounts.sh
bash tests/release/verify-release.sh
```

초기 운영 계정 생성, Compose 설정 및 테스트 재현 방법은 [로컬 실행 및 검증](docs/local-development.md)에 있습니다. 역할별 권한과 조직 ERD는 [로그인과 조직 권한](docs/organization-and-access.md)에, 결재 상태도와 API·데모 절차는 [비품 구매와 전자결재](docs/purchase-approvals.md)에 있습니다. [휴가·내 업무·공지](docs/leave-work-and-notices.md)에서 잔액 차감과 취소 규칙, 공개 범위를 확인할 수 있습니다.

무료 웹 서비스와 Neon DB의 배포·복구 절차, 공개 데모의 재배포 검증 결과는 [Render와 Neon 배포 가이드](docs/deployment-and-recovery.md)에 있습니다. Wiki에 게시한 문서의 [원본](docs/wiki/Home.md)도 이 저장소에서 관리합니다.

## 저장소 구성

| 경로 | 역할 |
| --- | --- |
| `apps/web` | React 19, Vite, Material UI, React Router, TanStack Query, 구매 입력 폼 |
| `apps/api` | Express 5, Helmet, PostgreSQL 연결 및 정적 파일 제공 |
| `packages/contracts` | 앱 사이에서 사용할 Zod 요청 검증 스키마와 타입 |
| `db/migrations` | node-pg-migrate 마이그레이션 |
| `tests/e2e` | Playwright 브라우저 및 HTTP 검사 |
| `docs` | 로컬 실행과 검증 문서 원본 |
