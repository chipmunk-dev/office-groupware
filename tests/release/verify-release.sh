#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
previous_ref="${RELEASE_PREVIOUS_REF:-a9d46a8e2f92c7a48844ddd9e123b44d56781a60}"
previous_commit=$(git rev-parse --verify "$previous_ref^{commit}")

export COMPOSE_PROJECT_NAME="groupware-release-$(date +%s)-$$"
# This database is internal to the verification network.
export POSTGRES_PASSWORD=release_verify_only
network="${COMPOSE_PROJECT_NAME}_default"
candidate_image="${COMPOSE_PROJECT_NAME}-app"
previous_image="${COMPOSE_PROJECT_NAME}-previous"
containers=()
database_url="postgresql://groupware:$POSTGRES_PASSWORD@db:5432"
session_secret='release-test-only-shared-secret-for-compatibility'
bootstrap_email='release-operator@example.test'
bootstrap_password='release-verification-test-password'

run_release_compose() {
  docker compose "$@"
}

release_sql() {
  run_release_compose exec -T db psql -X -qAt -v ON_ERROR_STOP=1 -U groupware -d "$1" -c "$2"
}

cleanup_release_containers() {
  if (("${#containers[@]}" > 0)); then
    docker container stop "${containers[@]}" >/dev/null || true
    docker container rm "${containers[@]}" >/dev/null || true
  fi
  run_release_compose down
}

start_release_app() {
  local name="$COMPOSE_PROJECT_NAME-$1"
  shift
  docker run --detach --name "$name" --network "$network" "$@" >/dev/null
  containers+=("$name")
}

printf 'Release verification project %s, previous server %s\n' "$COMPOSE_PROJECT_NAME" "$previous_commit"
trap cleanup_release_containers EXIT
run_release_compose config --quiet
run_release_compose build --no-cache app
git archive --format=tar "$previous_commit" | docker build --target runtime --tag "$previous_image" -
run_release_compose up --wait --wait-timeout 90 db

# Fresh database, followed by an idempotent migration run.
run_release_compose run --no-deps --rm -T migrate
run_release_compose run --no-deps --rm -T migrate
release_sql groupware "SELECT name FROM pgmigrations ORDER BY id"

# Simulate data written before the accounts, purchase and leave migrations.
release_sql postgres 'CREATE DATABASE groupware_upgrade'
run_release_compose run --no-deps --rm -T -e DATABASE_URL="$database_url/groupware_upgrade"   migrate npm exec -- node-pg-migrate up 1 --migrations-dir db/migrations
release_sql groupware_upgrade "INSERT INTO departments (name) VALUES ('Release baseline department')"
run_release_compose run --no-deps --rm -T -e DATABASE_URL="$database_url/groupware_upgrade" migrate
test "$(release_sql groupware_upgrade "SELECT name FROM departments WHERE name = 'Release baseline department'")" = 'Release baseline department'
test "$(release_sql groupware 'SELECT name FROM pgmigrations ORDER BY id')" =   "$(release_sql groupware_upgrade 'SELECT name FROM pgmigrations ORDER BY id')"
printf 'Fresh and upgraded database migrations agree, existing department preserved\n'

run_release_compose run --no-deps --rm -T   -e DATABASE_URL="$database_url/groupware_upgrade"   -e BOOTSTRAP_ADMIN_EMAIL="$bootstrap_email" -e BOOTSTRAP_ADMIN_PASSWORD="$bootstrap_password"   migrate npm run db:bootstrap-admin
release_sql postgres 'CREATE DATABASE groupware_demo'
start_release_app unprepared -e DEMO_MODE=true -e SESSION_SECRET="$session_secret" \
  -e DATABASE_URL="$database_url/groupware_demo" "$candidate_image"
test "$(timeout 25 docker container wait "$COMPOSE_PROJECT_NAME-unprepared")" = 1
printf 'Demo runtime refused an unprepared database\n'

# Exercise the same schema and seeding implementation as the Neon initializer.
docker run --rm --interactive --network "$network" \
  -e DATABASE_URL="$database_url/groupware_demo" -e OTHER_DATABASE_URL="$database_url/groupware_upgrade" \
  -e DEMO_SEED_PASSWORD="$bootstrap_password" "$candidate_image" node --input-type=module - <<'NODE'
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { matchesPassword } from './apps/api/dist/accounts/password.js';
import { prepareDemoDatabase } from './apps/api/dist/prepare-demo-db.js';

const { DATABASE_URL, OTHER_DATABASE_URL, DEMO_SEED_PASSWORD } = process.env;
const oldPassword = 'release-test-previous-demo-password';
const reset = { resetPassword: true };
await assert.rejects(prepareDemoDatabase(OTHER_DATABASE_URL, DEMO_SEED_PASSWORD, reset), /groupware_demo/);
await assert.rejects(prepareDemoDatabase(DATABASE_URL, DEMO_SEED_PASSWORD, reset), /초기화/);
const prepared = await prepareDemoDatabase(DATABASE_URL, oldPassword);
assert.ok(prepared.applied > 0);
assert.equal(prepared.seeded, true);
assert.deepEqual(await prepareDemoDatabase(DATABASE_URL, DEMO_SEED_PASSWORD), { applied: 0, seeded: false });
console.log('Demo database preparation passed on empty and already initialized databases');

const pool = new Pool({ connectionString: DATABASE_URL });
const selectAccounts = 'SELECT email, password_hash, session_version FROM employees ORDER BY email';
try {
  const { rows: before } = await pool.query(selectAccounts);
  assert.equal(before.length, 3);
  for (const account of before) assert.ok(await matchesPassword(oldPassword, account.password_hash));
  assert.deepEqual(await prepareDemoDatabase(DATABASE_URL, DEMO_SEED_PASSWORD, reset), { applied: 0, seeded: false });
  const { rows: after } = await pool.query(selectAccounts);
  assert.deepEqual(after.map(({ email }) => email), before.map(({ email }) => email));
  for (const [index, account] of after.entries()) {
    assert.equal(account.session_version, before[index].session_version + 1);
    assert.equal(await matchesPassword(oldPassword, account.password_hash), false);
    assert.ok(await matchesPassword(DEMO_SEED_PASSWORD, account.password_hash));
  }
  console.log('Demo account password reset passed; existing session versions invalidated');
} finally {
  await pool.end();
}
NODE

for attempt in 1 2; do
  run_release_compose exec -T db psql -X -q -v ON_ERROR_STOP=1 -U groupware -d groupware_demo -f - < db/demo-content.sql
done
test "$(release_sql groupware_demo "SELECT count(*) FROM approval_events WHERE changes->>'demoBatch' = 'office-demo-v1'")" = 9
test "$(release_sql groupware_demo 'SELECT count(*) FROM notices')" = 3
test "$(release_sql groupware_demo "SELECT days FROM leave_balances b JOIN employees e ON b.employee_id = e.id WHERE e.role = 'employee'")" = 13
if run_release_compose exec -T db psql -X -q -v ON_ERROR_STOP=1 -U groupware -d groupware_upgrade -f - < db/demo-content.sql >/dev/null 2>&1; then
  printf '%s\n' 'Sample seed accepted a normal workspace' >&2
  exit 1
fi
printf 'Demo samples passed count, balance, repeat run, and non-demo guard checks\n'

start_release_app previous -e LOCAL_HTTP=true   -e SESSION_SECRET="$session_secret" -e DATABASE_URL="$database_url/groupware_upgrade" "$previous_image"
start_release_app candidate -e LOCAL_HTTP=true   -e SESSION_SECRET="$session_secret" -e DATABASE_URL="$database_url/groupware_upgrade" "$candidate_image"
start_release_app demo -e TRUST_PROXY=1 -e DEMO_MODE=true   -e SESSION_SECRET="$session_secret" -e DATABASE_URL="$database_url/groupware_demo" "$candidate_image"
start_release_app demo-browser -e LOCAL_HTTP=true -e DEMO_MODE=true \
  -e SESSION_SECRET="$session_secret" -e DATABASE_URL="$database_url/groupware_demo" "$candidate_image"

docker run --rm --interactive --network "$network" "$candidate_image" node --input-type=module - \
  "http://$COMPOSE_PROJECT_NAME-previous:3000" "http://$COMPOSE_PROJECT_NAME-candidate:3000" \
  "http://$COMPOSE_PROJECT_NAME-demo:3000" "http://$COMPOSE_PROJECT_NAME-demo-browser:3000" \
  "$bootstrap_email" "$bootstrap_password" < tests/release/verify-runtime.mjs
run_release_compose --profile test build e2e
run_release_compose --profile test run --no-deps --rm -T \
  -e PLAYWRIGHT_BASE_URL="http://$COMPOSE_PROJECT_NAME-demo-browser:3000" -e E2E_PUBLIC_DEMO=true \
  e2e npm test --workspace @groupware/e2e -- purchases.spec.ts

release_sql postgres 'CREATE DATABASE groupware_restore'
run_release_compose exec -T db pg_dump -U groupware -d groupware_upgrade -Fc |
  run_release_compose exec -T db pg_restore -U groupware -d groupware_restore --exit-on-error
test "$(release_sql groupware_restore 'SELECT name FROM pgmigrations ORDER BY id')" =   "$(release_sql groupware_upgrade 'SELECT name FROM pgmigrations ORDER BY id')"
test "$(release_sql groupware_restore "SELECT p.quantity FROM purchase_requests p WHERE p.item_name = 'Release verification monitor'")" = 2
printf 'Logical backup restored to a separate database, migration history and purchase preserved\n'
