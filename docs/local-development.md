# 로컬 실행 및 검증

## 준비

Ubuntu에서 Docker 엔진 연결, Docker Compose, Git을 확인합니다.

```bash
docker version
docker compose version
git --version
```

`docker version`에 `Server`가 표시되어야 합니다. WSL 2에서 Docker Desktop을 쓴다면 Ubuntu의 WSL Integration을 활성화합니다. [Docker Desktop WSL 2 문서](https://docs.docker.com/desktop/features/wsl/)

```bash
cp -n .env.example .env
docker compose config --quiet
docker compose up --build --wait
docker compose ps --all
```

| 변수 | 기본값 | 용도 |
| --- | --- | --- |
| `APP_PORT` | `3000` | 호스트에서 열리는 포트입니다. 앱은 로컬 루프백에 바인딩됩니다. |
| `POSTGRES_PASSWORD` | `groupware_local` | 로컬 PostgreSQL 초기화에 사용하는 비밀번호입니다. 이 예시는 로컬 전용입니다. |
| `SESSION_SECRET` | 로컬 예시 값 | 세션 쿠키 서명에 사용합니다. 운영 환경에서는 무작위로 생성한 비밀값을 별도로 지정합니다. |

Compose는 로컬 비밀번호를 `DATABASE_URL`에 넣습니다. 값을 바꿀 때는 URL에서 그대로 쓸 수 있는 문자(영문, 숫자, `-`, `_`)로 구성하세요. 이미 초기화된 볼륨의 DB 비밀번호는 .env 값을 바꿔도 자동으로 변경되지 않습니다. Compose 밖에서는 실행 환경에서 `DATABASE_URL`과 필요한 경우 `PORT`를 지정합니다.

로컬 Compose는 `LOCAL_HTTP=true`를 설정합니다. 브라우저가 HTTP로 제공되는 스크립트를 HTTPS로 바꾸지 않도록 Helmet의 `upgrade-insecure-requests` 지시어를 생략합니다. HTTPS 배포에서는 이 변수를 지정하지 않으면 Helmet 기본 지시어가 적용됩니다.

DB가 준비되면 `migrate` 서비스가 먼저 실행됩니다. 종료 코드가 0이면 앱을 시작합니다. 마이그레이션으로 부서, 직원, 세션, 전자결재 및 구매 테이블을 만들고 적용 이력은 `pgmigrations`에 기록합니다. PostgreSQL 18의 이름 있는 볼륨은 `/var/lib/postgresql`에 연결합니다. [PostgreSQL 공식 Docker 이미지 문서](https://hub.docker.com/_/postgres)

## 첫 운영 담당자 생성

빈 DB에는 계정이 없습니다. 앱을 기동한 뒤 Ubuntu 터미널에서 아래 명령을 실행합니다.

```bash
read -r -p '운영 담당자 이메일 ' BOOTSTRAP_ADMIN_EMAIL
read -rs -p '운영 담당자 비밀번호 ' BOOTSTRAP_ADMIN_PASSWORD
printf '\n'
export BOOTSTRAP_ADMIN_EMAIL BOOTSTRAP_ADMIN_PASSWORD
docker compose run --no-deps --rm -T \
  -e BOOTSTRAP_ADMIN_EMAIL -e BOOTSTRAP_ADMIN_PASSWORD app npm run db:bootstrap-admin
unset BOOTSTRAP_ADMIN_EMAIL BOOTSTRAP_ADMIN_PASSWORD
```

비밀번호는 12~128자를 사용합니다. 운영 담당자 계정이 없는 DB에서만 생성 명령이 동작합니다. [로그인](http://localhost:3000/login) 후 **조직 관리**에서 부서와 계정을 생성할 수 있습니다.

## 데모 예시 데이터

별도 Compose 프로젝트에 가상 직원·팀장·구매 담당자 3개를 초기화했다면 [데모 예시 데이터](../db/demo-content.sql)를 추가할 수 있습니다. 아래 명령의 `groupware-ui-preview`는 대상 데모 프로젝트 이름입니다.

```bash
docker compose -p groupware-ui-preview exec -T db \
  psql -X -v ON_ERROR_STOP=1 -U groupware -d groupware -f - < db/demo-content.sql
```

비품 구매 6건과 휴가 3건, 부서·전사 공지 3건을 추가합니다. 팀장 결재 대기와 구매 처리 대기 목록에서 이어서 체험할 수 있습니다. 승인된 휴가가 팀 일정에 표시되며, 기존 기록을 유지하고 같은 예시를 한 번만 추가합니다.

## 브라우저와 API 확인

```bash
curl --fail --silent --show-error http://localhost:3000/healthz
curl --include --header 'Accept: text/html' http://localhost:3000/api/missing
```

첫 요청은 DB 조회에 성공하면 HTTP 200과 `{"status":"ok"}`을 반환합니다. DB 조회 실패 시 HTTP 503을 반환합니다. 두 번째 요청은 HTML을 요청해도 HTTP 404와 JSON 오류를 반환합니다.

[구매 신청서](http://localhost:3000/requests/purchase/new)를 직접 열고 새로고침합니다. 품목, 정수 수량, 원 단위 정수 가격, 필요일, 사유를 채운 뒤 **입력 확인**을 누르면 확인 내용이 표시됩니다. 폼 미리보기의 데이터는 브라우저 메모리에 있으며 새로고침하면 초기화됩니다.

```bash
docker compose build app
docker compose run --rm --build e2e
```

앱 빌드는 `npm ci`, `npm run typecheck`(`tsc -b`), Vite 빌드를 실행합니다. 폼 입력 타입은 문자열이며 Zod 검증을 통과한 수량과 단가는 숫자로 변환됩니다. Playwright는 Docker의 Chromium에서 홈의 서버 상태, 폼 오류 및 확인 결과, React 경로 새로고침, JSON 404를 검사합니다.

## 로그인·조직·전자결재·휴가 검증

```bash
bash tests/e2e/verify-accounts.sh
```

고유한 Compose 프로젝트를 만들고 검증용 운영 계정을 생성한 뒤 Vitest, 실제 PostgreSQL을 사용하는 Supertest, Playwright를 실행합니다. 브라우저에서 권한별 조직 관리와 비활성화 흐름을 확인하고, 직원의 구매 신청부터 팀장 승인과 구매 완료까지 실행합니다. 휴가 부여·승인·취소·잔액 복구, 팀 일정 및 부서 공지도 검사합니다. 기본 포트 `43122`는 `ACCOUNTS_TEST_PORT`로 변경할 수 있습니다. 검사 후 해당 프로젝트의 컨테이너와 네트워크를 정리하고 DB 볼륨과 이미지는 보존합니다.

## 빈 DB 마이그레이션 및 볼륨 보존 재현

Docker가 정상 연결되는 Ubuntu 터미널에서 전체 기반 검사를 실행할 수 있습니다.

```bash
bash tests/e2e/verify-foundation.sh
```

스크립트는 고유한 Compose 프로젝트를 만들어 앱 빌드와 타입 검사, 빈 DB 마이그레이션, 헬스 체크, DB 컨테이너 재생성 및 데이터 보존, Playwright 검사를 차례로 실행합니다. 기본 포트는 `43121`이며, 이미 사용 중이면 `FOUNDATION_PORT=43122 bash tests/e2e/verify-foundation.sh`처럼 지정합니다. 검사가 끝나면 해당 프로젝트의 앱과 DB를 멈추고 검증 볼륨을 보존합니다.

아래 명령으로 DB 검증 부분만 직접 실행할 수도 있습니다.

별도의 Compose 프로젝트에서 실행합니다. `43119`가 이미 사용 중이면 다른 포트를 지정하세요.

```bash
export COMPOSE_PROJECT_NAME="groupware-foundation-$RANDOM"
export APP_PORT=43119
docker compose up --build --wait
docker compose logs migrate
docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U groupware -d groupware \
  -c 'SELECT name FROM pgmigrations ORDER BY id;'
docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U groupware -d groupware \
  -c "INSERT INTO departments(name) VALUES ('검증용 부서') RETURNING id, name;"
docker compose ps --quiet db
docker compose down
docker compose up --wait
docker compose ps --quiet db
docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U groupware -d groupware \
  -c "SELECT id, name FROM departments WHERE name = '검증용 부서';"
docker compose logs migrate
curl --fail --silent --show-error "http://localhost:$APP_PORT/healthz"
docker compose down
unset COMPOSE_PROJECT_NAME APP_PORT
```

처음에는 마이그레이션이 적용되고, 두 번째 기동 시에는 이미 적용된 것으로 처리됩니다. DB 컨테이너 ID는 바뀌고 조회되는 부서 ID와 이름은 같아야 합니다.

`docker compose down`은 컨테이너를 내리고 이름 있는 볼륨을 보존합니다. `docker compose down --volumes`는 해당 프로젝트의 DB 데이터까지 삭제하므로 검증 데이터가 더 이상 필요 없을 때만 사용하세요.

## 1단계 검증 결과

2026년 12월 15일(한국 시간), WSL 2 Ubuntu에서 `bash tests/e2e/verify-foundation.sh`를 실행한 결과입니다. 앱 컨테이너는 Node.js 24.24.0을 사용했고 DB는 PostgreSQL 18.7로 실행했습니다.

| 검사 | 결과 |
| --- | --- |
| Docker 앱 빌드 | TypeScript 타입 검사와 Vite 빌드 통과 |
| 빈 DB 마이그레이션 | `departments` 테이블 및 적용 이력 생성 |
| DB 컨테이너 재생성 | 부서 데이터와 마이그레이션 이력 보존. 재기동 시 추가로 적용할 마이그레이션 없음 |
| `GET /healthz` | DB 재생성 후 HTTP 200 및 `{"status":"ok"}` 확인 |
| Playwright Chromium | 구매 폼 검증, React 경로 새로고침, 없는 API 경로의 JSON 404까지 3건 통과 |

첫 브라우저 검사에서는 로컬 HTTP에서 React 화면이 렌더링되지 않았습니다. 로컬 Compose의 CSP 설정을 조정한 뒤 위 검증을 다시 실행해 통과했습니다.

## 2단계 검증 결과

먼저 프로젝트 내부 검증용 Node.js 24.24.0, PostgreSQL 18.7, Chromium으로 검사했습니다. 이후 일반 WSL 2 Ubuntu 터미널에서 `bash tests/e2e/verify-accounts.sh`를 실행해 전체 Compose 검증도 통과했습니다. 앱과 DB 기동, 마이그레이션, 초기 운영 계정 생성 후 API 및 브라우저 테스트 이미지를 빌드해 실행했습니다.

| 명령 | 결과 |
| --- | --- |
| `npm run build` | TypeScript 타입 검사 및 React 프로덕션 빌드 통과 |
| `npm run db:migrate` | 빈 DB에서 마이그레이션 적용 및 재실행 확인 |
| `npm run db:bootstrap-admin` | 초기 운영 계정 생성 성공 |
| `npm run test:unit` | Vitest 2건 통과 |
| `npm run test:integration` | 실제 PostgreSQL에서 Supertest 4건 통과. 기존 부서 데이터 보존, 세션 교체, 역할별 허용·거부, 비활성화 및 재활성화 후 이전 세션 차단 확인 |
| `npm test --workspace @groupware/e2e` | Chromium 4건 통과. 1단계 검사 3건과 2단계 조직 관리 브라우저 시나리오 1건 |
| `bash tests/e2e/verify-accounts.sh` | Compose에서 Vitest 2건, Supertest 4건, Playwright 4건 통과. 검사 후 검증 프로젝트의 앱과 DB 종료 |

## 3단계 검증 결과

먼저 프로젝트 전용 Node.js 24, PostgreSQL 18.7, Chromium에서 검사했습니다. 이후 일반 WSL 2 Ubuntu 터미널에서 `bash tests/e2e/verify-accounts.sh`를 실행해 Docker Compose에서도 전체 검증을 통과했습니다.

| 명령 | 결과 |
| --- | --- |
| `npm run build` | TypeScript 타입 검사 및 React 프로덕션 빌드 통과 |
| `npm run db:migrate` | 빈 DB의 마이그레이션 및 재실행 통과. 통합 검사에서 기존 운영 계정이 유지되고 구매 권한 기본값이 비활성임을 확인 |
| `npm run test:unit` | Vitest 5건 통과 |
| `npm run test:integration` | 실제 PostgreSQL에서 Supertest 7건 통과. 자기 결재, 타 부서 결재와 예전 버전의 승인 차단, 반려 이력 보존, 동시 구매 완료 요청 중 1건만 저장 확인 |
| `npm test --workspace @groupware/e2e` | Chromium 5건 통과. 직원 신청, 팀장 승인, 구매 담당자 완료, 작성자의 실제 금액 및 이력 확인 포함 |
| `docker compose --profile test config --quiet` | Compose 설정 검사 통과 |
| `bash tests/e2e/verify-accounts.sh` | Compose에서 API·브라우저 테스트 이미지 빌드 성공. Vitest 5건, Supertest 7건, Playwright 5건 통과. 검증 프로젝트의 앱과 DB 정상 종료 |

## 4단계 검증 결과

먼저 프로젝트 전용 Node.js 24, PostgreSQL 18.7, Chromium에서 검사했습니다. 이후 일반 WSL 2 Ubuntu 터미널에서 `bash tests/e2e/verify-accounts.sh`를 실행해 Docker Compose에서도 전체 검증을 통과했습니다.

| 명령 | 결과 |
| --- | --- |
| `npm run build` | TypeScript 타입 검사 및 React 프로덕션 빌드 통과 |
| `npm run db:migrate` | 새 DB에 마이그레이션 적용 및 두 번째 실행 시 추가 변경 없음 확인 |
| `npm run test:unit` | Vitest 8건 통과. 한국 날짜 경계와 평일 계산 포함 |
| `npm run test:integration` | 실제 PostgreSQL에서 Supertest 11건 통과. 동일 문서와 서로 다른 문서의 승인 경쟁에서 각각 독립 연결 두 개의 잠금 대기 확인. 잔액 차감·복구, 휴가 중복, 시작 후 취소 차단 및 부서 공지 범위 확인 |
| `npm test --workspace @groupware/e2e` | Chromium 6건 통과. 휴가 부여·신청·승인·팀 일정·취소·잔액 복구와 부서 공지 포함 |
| `docker compose --profile test config --quiet` | Compose 설정 검사 통과 |
| `bash tests/e2e/verify-accounts.sh` | Compose에서 API·브라우저 테스트 이미지 빌드 성공. Vitest 8건, Supertest 11건, Playwright 6건 통과. 검증 프로젝트의 앱과 DB 정상 종료 |

## 5단계 검증 결과

| 검사 | 결과 |
| --- | --- |
| `bash tests/release/verify-release.sh` | 캐시 없는 후보 이미지 빌드, 빈 DB 마이그레이션 재실행, 기존 부서 데이터가 있는 DB 업그레이드 통과 |
| 이전 앱과 후보 앱 호환 | 4단계 커밋 `a9d46a8`과 후보 앱을 새 스키마에서 실행. 세션 이어받기와 구매 문서 생성·조회·수정 통과 |
| 공개 데모 제한과 라우팅 | 테스트 프록시 헤더를 사용한 Secure 쿠키, 관리자 기능 차단, 데모 구매 흐름, React 화면 경로와 API JSON 404 확인 |
| 논리 백업·복구 | 기존 DB를 별도 DB에 복원한 뒤 마이그레이션 이력과 구매 데이터 비교 통과 |
| `bash tests/e2e/verify-accounts.sh` | Docker Compose에서 Vitest 8건, Supertest 11건, Playwright 6건 통과 |
| CI와 Render 설정 검사 | `actionlint`와 Render 공식 JSON Schema 검증 통과 |

5단계 로컬 검증은 Render 인스턴스를 만들지 않고 실행했습니다. GitHub 호스팅 실행 결과는 워크플로를 커밋하고 푸시한 뒤 확인할 수 있습니다. 배포와 복구 절차는 [Render 배포와 복구](deployment-and-recovery.md)를 참고하세요.

## 6단계 전 무료 배포 후보 검증

기존 유료 Render 구성에서 무료 웹 서비스와 외부 Neon DB를 사용하는 구성으로 변경했습니다. Render의 배포 전 명령과 Shell 없이 [무료 배포 가이드](deployment-and-recovery.md)의 로컬 준비 스크립트로 스키마와 데모 계정을 만듭니다.

| 명령 또는 검사 | 결과 |
| --- | --- |
| Render 공식 JSON Schema | `render.yaml` 검증 통과. 무료 웹 서비스 1개, Render DB 생성 없음, `DATABASE_URL` 별도 입력 확인 |
| `bash tests/release/verify-release.sh` | 데모 초기화 전 기동 거부, 잘못된 DB 대상 거부, 새 DB 초기화와 재실행 통과. 이전 앱 호환, 데모 구매, 백업·복구 재검증 통과 |
| `bash tests/e2e/verify-accounts.sh` | 실제 Docker Compose에서 Vitest 10건, Supertest 11건, Playwright 6건 통과 |

이번 검사에서는 Neon과 Render 리소스를 생성하지 않았습니다. 실제 Neon TLS 연결, Render 첫 접속과 재배포 데이터 보존은 공개 배포 단계에서 검증합니다.
