#!/usr/bin/env bash
set -euo pipefail
set +x

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
image="${NEON_DEMO_IMAGE:-office-groupware-neon-bootstrap:local}"
docker build --target runtime --tag "$image" .

read -r -s -p 'Neon groupware_demo 직접 연결 주소 ' DATABASE_URL
printf '\n'
read -r -s -p '가상 계정에 사용할 공개 데모 비밀번호 ' DEMO_SEED_PASSWORD
printf '\n'
export DATABASE_URL DEMO_SEED_PASSWORD
trap 'unset DATABASE_URL DEMO_SEED_PASSWORD' EXIT
docker run --rm -e DATABASE_URL -e DEMO_SEED_PASSWORD "$image" npm run db:prepare-neon-demo
