#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."

docker version --format 'Docker Server {{.Server.Version}}'
docker compose version

export COMPOSE_PROJECT_NAME="groupware-foundation-$(date +%s)-$$"
export APP_PORT="${FOUNDATION_PORT:-43121}"

run_verification_compose() {
  docker compose "$@"
}

query_verification_database() {
  run_verification_compose exec -T db psql -X -qAt -v ON_ERROR_STOP=1 -U groupware -d groupware -c "$1"
}

check_verification_app_health() {
  run_verification_compose exec -T app node --input-type=module -e '
    const response = await fetch("http://127.0.0.1:3000/healthz");
    const body = await response.json();
    if (response.status !== 200 || body.status !== "ok") {
      throw new Error(`Unexpected health response: ${response.status} ${JSON.stringify(body)}`);
    }
    console.log("GET /healthz → HTTP 200", JSON.stringify(body));
  '
}

stop_verification_services() {
  run_verification_compose stop app db || true
}

printf '검증 프로젝트 %s\n' "$COMPOSE_PROJECT_NAME"
run_verification_compose config --quiet
trap stop_verification_services EXIT
run_verification_compose up --build --wait --wait-timeout 120 db migrate app
run_verification_compose logs migrate
run_verification_compose exec -T app node --version
check_verification_app_health

migrations_before=$(query_verification_database 'SELECT name FROM pgmigrations ORDER BY id;')
if [[ -z "$migrations_before" ]]; then
  printf '마이그레이션 이력이 없습니다.\n' >&2
  exit 1
fi
db_before=$(run_verification_compose ps --quiet db)
mount_type=$(docker inspect --type container --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql"}}{{.Type}}{{end}}{{end}}' "$db_before")
if [[ "$mount_type" != volume ]]; then
  printf '/var/lib/postgresql에 이름 있는 볼륨이 연결되지 않았습니다.\n' >&2
  exit 1
fi
department_before=$(query_verification_database "INSERT INTO departments (name) VALUES ('검증용 부서') RETURNING id, name;")

run_verification_compose up --force-recreate --wait --wait-timeout 120 db migrate app
run_verification_compose logs migrate
db_after=$(run_verification_compose ps --quiet db)
department_after=$(query_verification_database "SELECT id, name FROM departments WHERE name = '검증용 부서';")
migrations_after=$(query_verification_database 'SELECT name FROM pgmigrations ORDER BY id;')
if [[ -z "$db_before" || -z "$db_after" || "$db_before" == "$db_after" ]]; then
  printf 'DB 컨테이너가 교체되지 않았습니다.\n' >&2
  exit 1
fi
if [[ -z "$department_before" || "$department_before" != "$department_after" ]]; then
  printf 'DB 컨테이너 재생성 후 부서 데이터를 확인하지 못했습니다.\n' >&2
  exit 1
fi
if [[ "$migrations_before" != "$migrations_after" ]]; then
  printf 'DB 컨테이너 재생성 후 마이그레이션 이력이 달라졌습니다.\n' >&2
  exit 1
fi
printf 'DB 컨테이너 교체 및 부서·마이그레이션 이력 보존 확인\n'
check_verification_app_health

run_verification_compose --profile test build e2e
run_verification_compose --profile test run --no-deps --rm e2e
