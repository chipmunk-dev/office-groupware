#!/usr/bin/env bash
set -euo pipefail
set +x

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
image="${NEON_DEMO_IMAGE:-office-groupware-neon-bootstrap:local}"
docker build --target runtime --tag "$image" .

read -r -s -p 'Neon groupware_demo 직접 연결 주소 ' DATABASE_URL
printf '\n'
export DATABASE_URL
trap 'unset DATABASE_URL' EXIT

docker run --rm -i -e DATABASE_URL "$image" node --input-type=module -e '
  import { readFileSync } from "node:fs";
  import { Client } from "pg";
  import { parseNeonDemoUrl } from "./apps/api/dist/prepare-demo-db.js";

  const connectionString = parseNeonDemoUrl(process.env.DATABASE_URL);
  const client = new Client({ connectionString, connectionTimeoutMillis: 10_000, statement_timeout: 30_000 });
  client.on("notice", (notice) => console.log(notice.message));
  try {
    await client.connect();
    await client.query(readFileSync(0, "utf8"));
    console.log("공개 데모 DB 예시 적용 확인");
  } catch (error) {
    console.error("데모 예시 적용 실패" + (error.code ? ` · 오류 코드 ${error.code}` : ""));
    process.exitCode = 1;
  } finally {
    await client.end();
  }
' < db/demo-content.sql
