# 배포와 복구

Render는 Docker 웹 서비스 한 개와 PostgreSQL 18 한 개를 사용합니다. 배포 전 마이그레이션이 성공한 뒤 Express가 기동합니다. 배포 시점의 커밋과 CI 결과를 기록하고, 공개 HTTPS에서 `/healthz`, API JSON 404, React 경로 새로고침, 구매 체험 흐름을 확인합니다.

- **배포 실패** — 마이그레이션 및 헬스 로그를 검토하고 이전 앱을 기준으로 영향 범위를 확인합니다.
- **앱 오류** — 스키마 호환성이 확인된 이전 배포로 앱을 되돌립니다.
- **데이터 손상** — 쓰기를 중단하고 별도 DB 인스턴스에 복구합니다. 부서, 계정, 문서 이력, 휴가 잔액을 대조한 뒤 연결을 전환합니다.

서비스 환경 변수, 첫 데모 계정 생성, 재배포 확인, 복구 순서와 비용 판단은 [배포·복구 가이드](https://github.com/chipmunk-dev/office-groupware/blob/main/docs/deployment-and-recovery.md)에 있습니다.
