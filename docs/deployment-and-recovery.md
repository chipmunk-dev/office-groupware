# Render 배포와 복구

## 배포 후보 구성

[render.yaml](../render.yaml)은 Singapore 리전에 Docker 웹 서비스 한 개와 PostgreSQL 18 한 개를 정의합니다. 웹 서비스는 저장소의 Dockerfile을 빌드하고, 같은 이미지에서 `npm run db:migrate`를 먼저 실행한 뒤 Express를 띄웁니다. DB 외부 IP 허용 목록을 비워 웹 서비스가 내부 연결을 사용하도록 구성합니다. 자동 배포와 미리보기 환경은 꺼둡니다. [Render Blueprint 명세](https://render.com/docs/blueprint-spec)

배포 전 명령과 시점 복구를 사용할 수 있는 유료 웹·DB 구성을 후보로 정했습니다. 웹 `0.5c-512mb`, DB `0.1c-256mb`, 저장 공간 1GB 설정을 담았습니다. 6단계에서 Render 화면의 지역, 계획, 예상 청구 금액을 확인하고 승인받은 뒤에만 Blueprint를 생성합니다. [Render 배포 전 명령](https://render.com/docs/deploys#pre-deploy-command) · [현재 Render 가격](https://render.com/pricing)

| 설정 | 동작 |
| --- | --- |
| `DATABASE_URL` | Render가 같은 리전의 DB 연결 문자열을 주입 |
| `SESSION_SECRET` | Render가 처음 생성한 값을 재배포 간 유지 |
| `TRUST_PROXY=1` | Render 프록시 뒤에서 원래 HTTPS 요청을 인식 |
| `PORT=10000` | Express가 Render에서 사용할 포트 |
| `DEMO_MODE=true` | 공개 체험에서 인사·조직 관리, 휴가 부여·취소, 공지 게시 차단 |
| `GET /healthz` | Express 및 DB 연결 상태를 확인하는 헬스 체크 |

HTTPS 배포에는 `LOCAL_HTTP`를 설정하지 않습니다. `/api` 오류는 JSON으로 받고, React 경로에서 새로고침할 때는 앱 HTML이 반환되는지 각각 확인합니다.

## 6단계 승인 후 첫 배포

1. GitHub Actions에서 릴리스 후보의 CI가 통과했는지 확인하고 배포할 커밋 SHA를 기록합니다.
2. 승인된 범위에서 GitHub 저장소와 Wiki 공개 설정을 적용합니다. 승인된 계획과 비용을 Render에서 확인한 뒤 Blueprint를 생성합니다.
3. 마이그레이션과 `/healthz` 헬스 체크가 통과했는지 Render 로그에서 확인합니다.
4. Render Shell에 접속해 **가상 데이터만 사용할 새 데모 DB**에 체험 계정을 생성합니다. 아래 명령은 비밀번호를 터미널에서 입력받습니다.

   ```bash
   read -rs -p '공개 데모용 비밀번호 ' DEMO_SEED_PASSWORD
   printf '\n'
   DEMO_SEED_PASSWORD="$DEMO_SEED_PASSWORD" npm run db:seed-demo
   unset DEMO_SEED_PASSWORD
   ```

   이메일은 `employee@portfolio.example`, `manager@portfolio.example`, `buyer@portfolio.example`입니다. 구매 담당자는 승인된 구매를 완료할 수 있습니다. 데모 초기화는 데모 모드에서만 실행되고, 기존 업무 계정이 있는 DB에는 생성하지 않습니다. 같은 데모 DB에서 다시 실행해도 기존 계정의 비밀번호나 자료를 변경하지 않습니다.
5. 공개 HTTPS에서 직원 신청 → 팀장 승인 → 구매 담당자 완료를 실행합니다. 구매 번호와 이력을 기록하고 같은 커밋을 재배포한 뒤 결과가 유지되는지 확인합니다.
6. 로그아웃 상태에서 공개 데모, GitHub 저장소, Wiki 링크가 열리는지 확인합니다. README에 공개 주소, 체험 계정, 구매 절차를 기록합니다. 공유 체험 계정에는 가상 정보만 입력합니다.

## 문제 발생 시

| 상황 | 조치 |
| --- | --- |
| 배포 전 마이그레이션 실패 | Render 로그에서 실패한 변경과 마지막 적용 이력을 확인합니다. 이전 앱 상태와 DB를 확인하고 원인을 고친 커밋을 배포합니다. |
| 새 앱만 실패하고 DB가 정상 | 공개 데모 제한과 스키마 호환성을 검증한 이전 운영 커밋으로 앱을 되돌립니다. 승인 기록과 잔액을 재확인합니다. |
| 데이터 손실 또는 훼손 | 쓰기를 중단하고 복구 목표 시점을 정합니다. 별도 DB 인스턴스에 복구해 정합성을 검증한 후 서비스 연결을 전환합니다. |

스키마 변경은 이전 앱이 새 스키마에서 동작하는지 검증한 뒤 배포합니다. 앱 롤백은 DB 마이그레이션을 되돌리지 않습니다. 데이터가 있는 DB에서 `down` 마이그레이션을 실행하면 정보가 손실될 수 있으므로 앱 롤백과 DB 복구를 별도로 판단합니다. Render의 시점 복구는 새 DB 인스턴스를 만들므로 실제 복구 실행 전에 비용을 승인받습니다. [Render 롤백](https://render.com/docs/rollbacks) · [Render PostgreSQL 복구](https://render.com/docs/postgresql-backups)

첫 공개 배포에서는 4단계의 이전 이미지가 로컬 스키마 호환성 비교에만 쓰입니다. 이 이미지에는 공개 데모 제한이 없으므로 공개 서비스의 롤백 대상으로 사용할 수 없습니다. 데모를 제공할 수 없는 상태라면 서비스의 공개 트래픽을 멈춘 뒤 수정된 후보를 검증합니다.

복구 DB를 승인하기 전에 `pgmigrations` 적용 이력, 부서와 직원, 승인·구매 이력, 휴가 상태와 잔액 원장을 원본 격리 사본이나 근거 자료와 비교합니다. 연결을 전환한 뒤에는 `/healthz`, 로그인, 본인 문서 읽기, 구매 핵심 시나리오를 실행합니다. 손실 범위와 전환 시각을 기록합니다.

## 로컬 릴리스 확인

```bash
bash tests/release/verify-release.sh
bash tests/e2e/verify-accounts.sh
```

첫 명령은 깨끗한 이미지 빌드, 빈 DB 마이그레이션, 데이터가 있는 스키마 업그레이드, 이전·후보 앱의 세션과 문서 호환, 공개 데모 제한, 분리된 DB로 논리 백업 복원을 검사합니다. 둘째 명령은 단위, PostgreSQL API 통합, 브라우저 테스트를 실행합니다. 이전 앱의 기본 비교 대상은 4단계 완료 커밋이며, 이후 릴리스에서는 `RELEASE_PREVIOUS_REF`에 현재 운영 버전을 지정합니다.
