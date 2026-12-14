#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
docker version --format 'Docker Server {{.Server.Version}}'

export COMPOSE_PROJECT_NAME="groupware-accounts-$(date +%s)-$$"
export APP_PORT="${ACCOUNTS_TEST_PORT:-43122}"
run_accounts_compose() {
  docker compose "$@"
}

stop_accounts_services() {
  run_accounts_compose stop app db || true
}

printf '검증 프로젝트 %s\n' "$COMPOSE_PROJECT_NAME"
run_accounts_compose config --quiet
trap stop_accounts_services EXIT
run_accounts_compose up --build --wait --wait-timeout 120 db migrate app
run_accounts_compose logs migrate
export BOOTSTRAP_ADMIN_EMAIL='operator@example.test'
export BOOTSTRAP_ADMIN_PASSWORD
BOOTSTRAP_ADMIN_PASSWORD=$(run_accounts_compose exec -T app node -e 'console.log(require("node:crypto").randomBytes(24).toString("hex"))')
export E2E_ADMIN_EMAIL="$BOOTSTRAP_ADMIN_EMAIL"
export E2E_ADMIN_PASSWORD="$BOOTSTRAP_ADMIN_PASSWORD"
run_accounts_compose run --no-deps --rm -T \
  -e BOOTSTRAP_ADMIN_EMAIL -e BOOTSTRAP_ADMIN_PASSWORD app npm run db:bootstrap-admin
run_accounts_compose --profile test build api-test e2e
run_accounts_compose --profile test run --no-deps --rm -T api-test
run_accounts_compose --profile test run --no-deps --rm -T \
  -e E2E_ADMIN_EMAIL -e E2E_ADMIN_PASSWORD e2e
