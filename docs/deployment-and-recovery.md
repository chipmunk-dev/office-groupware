# Render 무료 웹과 Neon 배포·복구

## 공개 데모 구성

[render.yaml](../render.yaml)은 Singapore 리전의 **Render 무료 Docker 웹 서비스 한 개**를 정의합니다. 애플리케이션 데이터와 세션은 별도의 **Neon 무료 PostgreSQL 18**에 저장합니다. Render PostgreSQL, 자동 배포, 미리보기 환경은 구성하지 않습니다. [Render Blueprint 명세](https://render.com/docs/blueprint-spec) · [Neon PostgreSQL 18](https://neon.com/blog/postgres-18)

Render 무료 웹은 15분간 방문이 없으면 중지되고, 다시 열 때 약 1분이 걸릴 수 있습니다. Neon은 비활성 시 연산을 중지하지만 DB 데이터에는 Render 무료 PostgreSQL의 30일 만료가 적용되지 않습니다. Render와 Neon의 사용량 한도와 대시보드의 예상 비용을 확인한 뒤 리소스를 생성합니다. [Render 무료 플랜](https://render.com/docs/free) · [Neon 무료 플랜](https://neon.com/docs/introduction/plans)

| Render 설정 | 동작 |
| --- | --- |
| `DATABASE_URL` | 운영자가 Neon의 `groupware_demo` 직접 연결 주소를 입력 |
| `SESSION_SECRET` | Render가 처음 생성한 값을 재배포 간 유지 |
| `TRUST_PROXY=1` | Render 프록시 뒤에서 원래 HTTPS 요청을 인식 |
| `PORT=10000` | Express가 Render에서 사용할 포트 |
| `DEMO_MODE=true` | 데모 전용 활성 계정을 시작 시 확인하고 역할별 체험 로그인 활성화. 인사·조직 관리, 휴가 부여·취소, 공지 게시 차단 |
| `GET /healthz` | Express와 DB 연결 상태를 확인 |

Neon 주소와 세션 비밀값은 저장소에 기록하지 않습니다. HTTPS 배포에는 `LOCAL_HTTP`를 설정하지 않습니다. Render 무료 웹의 배포 전 명령과 Shell 대신, 배포 전에 로컬 Docker에서 DB를 준비합니다. [Render 배포 전 명령](https://render.com/docs/deploys#pre-deploy-command)

## 6단계 승인 후 첫 배포

1. 배포할 커밋의 GitHub Actions 결과를 확인합니다. GitHub 저장소와 Wiki 공개는 승인된 범위에 맞춰 진행합니다.
2. Neon에서 Free 프로젝트를 만들고 PostgreSQL 18을 선택합니다. 이 프로젝트에 공개 체험 전용 데이터베이스 **`groupware_demo`**를 생성합니다. Neon의 **Connect**에서 이 DB를 선택하고 **Connection pooling**을 끈 직접 연결 주소를 복사합니다. [Neon 데이터베이스 관리](https://neon.com/docs/manage/databases) · [직접 연결과 풀링](https://neon.com/docs/connect/connection-pooling)
3. 일반 Ubuntu 터미널에서 준비 스크립트를 실행합니다. 첫 입력란에는 Neon의 `postgresql://` 주소 또는 `psql 'postgresql://…'` 예시 한 줄을 붙여넣습니다. 두 번째 입력란에는 공개 체험에 사용할 **가상 계정용** 비밀번호를 12~128자로 입력합니다.

   ```bash
   cd ~/dev/project
   bash scripts/prepare-neon-demo.sh
   ```

   이 스크립트는 Docker 런타임 이미지를 빌드하고 Neon 직접 연결에 서버 인증서 검증을 적용합니다. 대상 DB를 확인한 뒤 스키마를 적용하고, 가상 계정 3개를 생성합니다. 재실행하면 이미 적용한 마이그레이션과 기존 데모 계정을 유지합니다. 기존 데모 비밀번호는 다시 입력한다고 바뀌지 않습니다.
4. Render Dashboard에서 Blueprint를 연결합니다. **무료 웹 서비스 한 개만** 생성 대상으로 표시되는지 확인합니다. `DATABASE_URL`에 같은 DB의 직접 연결 주소를 넣되 `sslmode=verify-full`을 지정한 뒤 배포합니다. 연결 주소는 Render 비밀값 입력란에서만 사용합니다. [Render Blueprint 비밀값](https://render.com/docs/blueprint-spec#prompting-for-secret-values)
5. `/healthz`, `/api/missing`의 JSON 404, 구매 화면 경로 새로고침을 확인합니다. 첫 방문 지연을 고려해 첫 요청과 이후 요청을 각각 확인합니다.
6. 공개 사이트의 로그인 화면에서 **직원으로 체험하기 → 팀장으로 체험하기 → 구매 담당자로 체험하기** 순서로 역할을 바꿔 구매 흐름을 완료합니다. 역할을 바꿀 때 로그아웃합니다. 구매 문서 번호와 이력을 기록하고, 같은 커밋과 같은 DB 설정으로 재배포한 뒤 구매 기록과 이력이 유지되는지 확인합니다.
7. 로그아웃 상태에서 공개 데모·GitHub·Wiki 링크를 확인하고 README에 실제 URL, 가상 체험 계정, 첫 접속 안내를 기록합니다.

## 공개 데모 예시 데이터 추가

가상 계정 3개를 초기화한 DB에 구매 6건, 휴가 3건, 공지 3건을 추가합니다. 신청 상태와 처리 이력이 포함되며, 승인 휴가는 잔여일수를 차감하고 팀 일정에 표시됩니다.

```bash
bash scripts/seed-neon-demo-content.sh
```

숨김 입력란에 Render에서 사용하는 Neon `groupware_demo` 직접 연결 주소를 붙여넣습니다. 스크립트는 [예시 SQL](../db/demo-content.sql)을 검증된 TLS 연결에서 한 트랜잭션으로 적용합니다. 기존 문서와 공지는 보존하며, 재실행하면 이미 적용된 예시를 확인합니다.

## 재배포와 복구

새 스키마가 포함된 릴리스는 **이전 앱과 호환되는지** 로컬에서 확인하고, Neon DB를 백업한 뒤 직접 연결로 먼저 마이그레이션합니다. 그 다음 Render에서 승인된 커밋을 배포합니다. 기존 앱을 되돌릴 때는 마지막으로 검증한 **공개 데모 제한을 지원하는** 커밋을 사용하고, DB를 함께 되돌릴 필요가 있는지는 별도로 판단합니다.

| 상황 | 조치 |
| --- | --- |
| 데모 DB 초기화가 안 됨 | Render의 DB 주소와 DB 이름을 확인하고 로컬 준비 스크립트를 실행한 뒤 배포합니다. |
| 준비 스크립트에서 DB 선택 오류 | Neon Connect의 **Database**를 `groupware_demo`로 다시 고르고 **Connection pooling**을 끈 뒤 복사합니다. 기본 선택인 `neondb`나 풀이 적용된 주소는 사용할 수 없습니다. |
| 공개 체험 계정 비밀번호를 분실함 | `bash scripts/prepare-neon-demo.sh --reset-demo-password`를 실행해 Neon 직접 연결 주소와 새 체험용 비밀번호를 입력합니다. 기존 가상 계정 3개의 비밀번호를 한 트랜잭션으로 바꾸고 기존 로그인 세션을 만료시킵니다. |
| 새 후보 앱만 실패 | 기존 스키마와 호환되는 마지막 공개 데모 앱으로 되돌립니다. |
| 데이터 손실·훼손 | 공개 환경에서 새 쓰기를 막고 별도의 빈 복구 DB에 백업을 복원합니다. 이력과 잔액을 대조한 뒤 연결을 변경합니다. |
| 무료 사용량 한도 도달 | 두 서비스 대시보드에서 실행 시간·DB 사용량과 한도 초기화 시점을 확인합니다. 유료 전환은 별도 승인을 받습니다. |

백업과 복원에는 PostgreSQL 18 클라이언트의 `pg_dump --format=custom`과 `pg_restore --exit-on-error --single-transaction --no-owner --no-acl`을 사용합니다. 대상은 직접 연결 주소이며 libpq 기반 도구에서는 `sslmode=verify-full&sslrootcert=system`으로 서버를 검증합니다. 복원 전에 복구 대상을 빈 DB로 확인하고, 원본에는 복원 명령을 실행하지 않습니다. 백업 파일은 접근 제한된 로컬 위치에 보관하고 저장소에 추가하지 않습니다. [Neon TLS 연결](https://neon.com/docs/connect/connect-securely) · [플랜별 복구 이력](https://neon.com/docs/introduction/plans)

복구본에서 마이그레이션 이력, 직원·부서, 결재와 구매 이력, 휴가 상태와 잔액 원장을 대조합니다. 앱 연결을 바꾼 뒤 헬스 체크와 핵심 구매 흐름을 다시 확인합니다.

## 로컬 릴리스 확인

```bash
bash tests/release/verify-release.sh
bash tests/e2e/verify-accounts.sh
```

릴리스 검증은 깨끗한 이미지 빌드, 빈 DB와 기존 DB 마이그레이션, 이전 앱 호환, 데모 DB 초기화·재실행, 데모 비밀번호 재설정과 세션 만료, 미준비 DB 시작 거부, 데모 권한 제한, 논리 백업 복원을 검사합니다. Playwright는 실제 데모 런타임에서 세 역할 버튼으로 로그인해 구매 흐름을 완료합니다. 회귀 테스트는 단위, PostgreSQL API 통합, 브라우저 테스트입니다.

## 공개 배포 확인

- Neon의 데모 DB에 마이그레이션 4건을 적용하고 가상 계정 3개를 생성했습니다.
- 공개 서비스에서 Playwright의 홈·구매 미리보기, React 화면 새로고침, 헬스 체크와 JSON 404 검사 3개가 통과했습니다.
- 공개 서비스에서 세 역할로 로그인해 구매 문서 1번에 결재 요청, 승인, 구매 완료를 기록했습니다. Render 재배포가 Live 상태가 된 뒤 새 브라우저 세션으로 직원 계정에 로그인해 문서와 실제 금액 410,000원, 처리 이력 전체가 재배포 전과 일치함을 확인했습니다. [공개 데모](https://office-groupware.onrender.com/)
- GitHub 저장소와 Wiki는 로그인하지 않은 상태로 접속했습니다. Wiki 문서 9개와 홈의 문서 링크 8개를 확인했습니다. [GitHub 저장소](https://github.com/chipmunk-dev/office-groupware) · [Wiki](https://github.com/chipmunk-dev/office-groupware/wiki)
