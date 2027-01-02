#!/usr/bin/env bash
# 仅解析 Compose，不启动容器、不连接真实数据库。
set -Eeuo pipefail
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cd "$(dirname "$0")/../.."
cat > "$tmp/app.env" <<'ENV'
DB_PASSWORD=synthetic-ci-password
JWT_ACCESS_SECRET=synthetic-ci-secret-not-for-real-use
RENTAL_PII_ENCRYPTION_KEY=synthetic-ci-key
RENTAL_PII_LOOKUP_KEY=synthetic-ci-key
WEB_ORIGIN=https://test.example.invalid
ENV
cat > "$tmp/images.env" <<'ENV'
MIGRATION_IMAGE=ghcr.io/example/xpense-migration@sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc
SERVER_IMAGE=ghcr.io/example/xpense-server@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
WEB_IMAGE=ghcr.io/example/xpense-web@sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
ENV
printf 'POSTGRES_USER=xpense_admin\nPOSTGRES_PASSWORD=synthetic-ci-password\n' > "$tmp/db.env"
env -i PATH="$PATH" HOME="$HOME" docker compose --env-file "$tmp/db.env" -f infra/compose/compose.database.yaml config --format json > "$tmp/database.json"
for environment in test production; do
  case $environment in test) db=xpense_test; port=8081; cpu=0.5; memory=512m;; production) db=xpense_prod; port=8082; cpu=1.0; memory=1g;; esac
  env -i PATH="$PATH" HOME="$HOME" XPENSE_ENV="$environment" APP_DB_NAME="$db" APP_WEB_PORT="$port" APP_SUBNET="${port:2}" API_CPUS="$cpu" API_MEMORY="$memory" XPENSE_ENV_FILE="$tmp/app.env" \
    docker compose --project-name "xpense-$environment" --env-file "$tmp/app.env" --env-file "$tmp/images.env" \
    -f infra/compose/compose.prod.yaml --profile migration config --format json > "$tmp/$environment.json"
done
node --input-type=module - "$tmp" <<'JS'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const root = process.argv[2];
const config = (name) => JSON.parse(readFileSync(root + "/" + name + ".json"));
const db = config("database");
assert.equal(db.services.postgres.ports, undefined);
assert.equal(db.networks.test.name, "xpense-db-test");
assert.equal(db.networks.production.name, "xpense-db-production");
for (const [environment, database, port] of [["test", "xpense_test", "8081"], ["production", "xpense_prod", "8082"]]) {
  const { services, networks } = config(environment);
  assert.equal(networks.database.name, "xpense-db-" + environment);
  assert.equal(networks.database.external, true);
  for (const service of Object.values(services)) {
    assert.equal(service.build, undefined);
    assert.match(service.image, /@sha256:[a-f0-9]{64}$/);
  }
  assert.equal(services.web.networks.default.ipv4_address, services.server.environment.TRUSTED_PROXY_IP);
  assert.equal(services.server.environment.TRUSTED_PROXY_IP, "172.29." + port.slice(2) + ".2");
  assert.notEqual(services["db-prepare"].image, services.server.image);
  for (const service of Object.values(services)) {
    assert.ok(Number(service.cpus) > 0 && Number(service.mem_limit) > 0);
  }
  assert.equal(services.server.ports, undefined);
  assert.equal(services["db-prepare"].ports, undefined);
  assert.equal(services.server.environment.DATABASE_URL, "postgresql://" + database + ":synthetic-ci-password@postgres:5432/" + database);
  assert.equal(services.server.environment.DATABASE_URL, services["db-prepare"].environment.DATABASE_URL);
  assert.equal(services.web.ports.length, 1);
  assert.equal(services.web.ports[0].host_ip, "127.0.0.1");
  assert.equal(services.web.ports[0].published, port);
  assert.equal(services.web.networks.database, undefined);
}
process.stdout.write("Compose 配置与隔离校验通过\n");
JS
