# 아키텍처

```mermaid
flowchart LR
  Browser["브라우저 · React"] -->|HTTPS · 동일 출처| Express["Render 웹 서비스 · Express"]
  Express -->|React 정적 파일| Browser
  Express -->|"pg · 업무 데이터 및 세션"| DB[("Render PostgreSQL 18")]
  Migrate["배포 전 node-pg-migrate"] --> DB
  CI["GitHub Actions"] -->|"빌드 · API · 브라우저 테스트"| Express
```

브라우저는 Express에서 화면을 받고 같은 출처의 `/api`를 호출합니다. Express는 요청 검증, 세션, 문서 단위 권한, 상태 전이와 DB 트랜잭션을 담당합니다. React 앱은 PostgreSQL에 직접 연결하지 않습니다.

| 폴더 | 역할 |
| --- | --- |
| `apps/web` | React, Material UI, 라우팅, 상태 조회와 폼 |
| `apps/api` | Express, 세션, 인증·권한, 문서 처리 |
| `packages/contracts` | 요청 검증용 Zod 스키마 |
| `db/migrations` | 스키마 변경 |
| `tests/e2e`, `tests/release` | 브라우저 및 릴리스 검증 |
