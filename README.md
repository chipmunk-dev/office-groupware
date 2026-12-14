# 사내 그룹웨어

**공개 데모** — 6단계 배포 후 URL 게시 예정

직원이 요청하고 팀장이 결재하면 운영 담당자가 후속 처리하는 소규모 회사용 그룹웨어입니다. 비품 구매를 첫 업무로 구현한 뒤 같은 결재 흐름에 휴가를 연결합니다.

| 데모 역할 | 구매 업무 | 데모 로그인 |
| --- | --- | --- |
| 직원 | 비품 구매 신청 | 공개 데모에서 안내 예정 |
| 팀장 | 신청 내용 검토 및 승인 | 공개 데모에서 안내 예정 |
| 구매 담당자 | 실제 구매일과 금액을 기록하고 완료 처리 | 공개 데모에서 안내 예정 |

**구매 시나리오**

1. 직원이 품목, 수량, 예상 단가, 필요일, 사유를 입력하고 결재를 요청합니다.
2. 지정된 팀장이 내용을 확인하고 승인합니다.
3. 구매 권한이 있는 운영 담당자가 실제 구매일과 금액을 입력해 구매를 완료합니다.

## 현재 구현 범위

1단계에서 PostgreSQL 초기 마이그레이션, Express API, React 화면, 구매 신청서 입력 검증 및 Playwright 검사를 제공합니다. 구매 신청서 미리보기는 브라우저에서 동작합니다. 로그인, 결재, 구매 기록 저장은 후속 단계에서 구현합니다.

## 로컬 실행

Docker 엔진에 접속할 수 있는 WSL 2 Ubuntu 등에서 Docker Compose와 Git을 사용합니다. Node.js 24와 npm은 앱 컨테이너에, PostgreSQL 18은 DB 컨테이너에 들어 있습니다.

```bash
cp -n .env.example .env
docker compose up --build --wait
```

- [홈 화면](http://localhost:3000/)
- [구매 신청서 미리보기](http://localhost:3000/requests/purchase/new)
- [헬스 체크](http://localhost:3000/healthz)

```bash
docker compose run --rm --build e2e
```

Compose 설정, 타입 검사, 마이그레이션, 볼륨 보존 검증 절차는 [로컬 실행 및 검증](docs/local-development.md)에 있습니다.

## 저장소 구성

| 경로 | 역할 |
| --- | --- |
| `apps/web` | React 19, Vite, Material UI, React Router, TanStack Query, 구매 입력 폼 |
| `apps/api` | Express 5, Helmet, PostgreSQL 연결 및 정적 파일 제공 |
| `packages/contracts` | 앱 사이에서 사용할 Zod 요청 검증 스키마와 타입 |
| `db/migrations` | node-pg-migrate 마이그레이션 |
| `tests/e2e` | Playwright 브라우저 및 HTTP 검사 |
| `docs` | 로컬 실행과 검증 문서 원본 |
