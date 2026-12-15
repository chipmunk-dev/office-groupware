# 테스트 재현

Docker 엔진과 Compose가 동작하는 Ubuntu에서 저장소를 받아 아래 명령을 실행합니다.

```bash
bash tests/e2e/verify-accounts.sh
bash tests/release/verify-release.sh
```

첫 스크립트는 단위 테스트, 실제 PostgreSQL을 쓰는 API 통합 테스트, Chromium 브라우저 테스트를 실행합니다. 휴가 승인은 서로 다른 DB 연결이 잠금을 기다리는 것을 확인하여 중복 승인과 잔액 경쟁을 재현합니다.

둘째 스크립트는 캐시 없는 후보 이미지, 빈 DB 적용, 기존 데이터가 있는 DB 업그레이드, 이전 앱과의 호환, 공개 데모 제한, 별도 DB로 백업 복원까지 확인합니다. 실제 데모 런타임에 Playwright로 접속해 세 역할 버튼을 사용하고 구매 완료까지 검증합니다. 운영의 현재 커밋에 맞춰 `RELEASE_PREVIOUS_REF`를 지정할 수 있습니다.
