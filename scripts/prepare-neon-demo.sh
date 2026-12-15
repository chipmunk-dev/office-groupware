#!/usr/bin/env bash
set -euo pipefail
set +x

if (( $# > 1 )) || [[ $# -eq 1 && $1 != --reset-demo-password ]]; then
  printf '%s\n' '사용법: bash scripts/prepare-neon-demo.sh [--reset-demo-password]' >&2
  exit 2
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
image="${NEON_DEMO_IMAGE:-office-groupware-neon-bootstrap:local}"
docker build --target runtime --tag "$image" .

read -r -s -p 'Neon groupware_demo 직접 연결 주소 ' DATABASE_URL
printf '\n'
read -r -s -p '가상 계정에 사용할 공개 데모 비밀번호 ' DEMO_SEED_PASSWORD
printf '\n'
if (( $# == 1 )); then
  read -r -s -p '새 공개 데모 비밀번호 다시 입력 ' demo_password_confirmation
  printf '\n'
  if [[ $DEMO_SEED_PASSWORD != "$demo_password_confirmation" ]]; then
    printf '%s\n' '입력한 비밀번호가 서로 다릅니다.' >&2
    exit 1
  fi
  unset demo_password_confirmation
fi
export DATABASE_URL DEMO_SEED_PASSWORD
trap 'unset DATABASE_URL DEMO_SEED_PASSWORD' EXIT
docker run --rm -e DATABASE_URL -e DEMO_SEED_PASSWORD "$image" npm run db:prepare-neon-demo -- "$@"
