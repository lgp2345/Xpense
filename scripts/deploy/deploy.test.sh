#!/usr/bin/env bash
# 使用模拟 CLI 验证发布顺序和失败行为，不连接 Docker 或数据库。
set -Eeuo pipefail
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
export XPENSE_DEPLOY_ROOT="$root" TRACE="$root/trace"
export PATH="$root/bin:$PATH"
version=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-1-1
release="$root/releases/$version"
mkdir -p "$root/bin" "$root/database" "$root/test" "$root/production" "$release"
touch "$root/database/.env" "$root/database/compose.yaml" "$root/test/.env" "$root/production/.env"
touch "$release/compose.prod.yaml"
for service in SERVER WEB MIGRATION; do
  printf '%s_IMAGE=ghcr.io/example/xpense-%s@sha256:%064d\n' "$service" "$(echo "$service" | tr A-Z a-z)" 1
done > "$release/images.env"
cp "$(dirname "$0")/retention.py" "$root/bin/"
cp "$(dirname "$0")"/{deploy,backup,rollback,gateway,storage}.sh "$root/bin/"
touch "$root/bin/compose.prod.yaml"
printf 'ghcr.io/example/xpense\n' > "$root/repository"

cat > "$root/bin/docker" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$TRACE"
case "$*" in
  *'imagetools inspect'*) printf 'Digest: sha256:%064d\n' 0 ;;
  *'config --format json'*)
    origin=http://localhost:8081
    [[ $XPENSE_ENV != production ]] || origin=https://app.example.com
    printf '{"services":{"server":{"environment":{"WEB_ORIGIN":"%s"}}}}' "$origin" ;;
  *'ps --status running'*) printf 'server\nweb\n' ;;
  *'stop web server'*) [[ ${FAIL_AT:-} != stop ]] ;;
  *'pg_dump -Fc'*) printf 'archive' ;;
  *'pg_restore -l'*) cat >/dev/null ;;
  *'run --rm --no-deps db-prepare'*) [[ ${FAIL_AT:-} != migrate ]] ;;
  *'up -d --no-build'*) [[ ${FAIL_AT:-} != start ]] ;;
esac
MOCK
cat > "$root/bin/curl" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "curl $*" >> "$TRACE"
[[ ${FAIL_AT:-} != health ]] || exit 1
case "$*" in
  *'https://'*'/api/ready') printf '{"code":"OK","message":"ok","data":{"ok":true,"service":"server","database":"ready"}}' ;;
  *'http_code'*) printf 200 ;;
esac
MOCK
cat > "$root/bin/flock" <<'MOCK'
#!/usr/bin/env bash
exit 0
MOCK
chmod +x "$root/bin/"*
: > "$TRACE"

# 正式环境不可跳过测试部署。
if bash "$root/bin/deploy.sh" production "$version"; then exit 1; fi
[[ ! -s $TRACE ]]
for stage in migrate start health; do
  : > "$TRACE"
  if FAIL_AT=$stage bash "$root/bin/deploy.sh" test "$version"; then exit 1; fi
  [[ ! -e $release/test-passed && ! -e $root/test/current ]]
  if [[ $stage == migrate ]]; then
    if grep -q 'up -d --no-build' "$TRACE"; then exit 1; fi
  fi
  [[ $(tail -n 1 "$TRACE") == *'stop web server' ]]
done

: > "$TRACE"
bash "$root/bin/deploy.sh" test "$version"
[[ -f $release/test-passed && $(cat "$root/test/current") == "$version" ]]
# 测试部署与回滚均不生成备份，备份脚本也拒绝测试库。
if grep -Eq 'pg_dump|pg_restore' "$TRACE"; then echo '测试环境不应备份'; exit 1; fi
bash "$root/bin/rollback.sh" test "$version" --compatible-schema
if bash "$root/bin/backup.sh" test; then exit 1; fi
if grep -Eq 'pg_dump|pg_restore' "$TRACE"; then exit 1; fi
[[ ! -d $root/backups/test ]]

: > "$TRACE"
if FAIL_AT=stop bash "$root/bin/deploy.sh" production "$version"; then exit 1; fi
if grep -Eq 'run --rm --no-deps db-prepare|up -d --no-build' "$TRACE"; then exit 1; fi
[[ ! -e $root/production/current ]]
: > "$TRACE"
bash "$root/bin/deploy.sh" production "$version"
if grep -Eq 'pg_dump|pg_restore' "$TRACE"; then echo '正式部署不应备份'; exit 1; fi
# 正式环境先检查 HTTPS，再停服、迁移、启动并检查内外入口。
order=$(grep -E 'stop web server|pg_dump -Fc|run --rm --no-deps db-prepare|up -d --no-build|^curl' "$TRACE" |
  sed -E 's/.*(stop web server|pg_dump -Fc|run --rm --no-deps db-prepare|up -d --no-build).*/\1/; s/^curl.*$/curl/')
[[ $order == $'curl\nstop web server\nrun --rm --no-deps db-prepare\nup -d --no-build\ncurl\ncurl\ncurl\ncurl' ]]
[[ $(cat "$root/production/current") == "$version" ]]
grep -q 'xpense-production' "$TRACE"
grep -q '127.0.0.1:8082/api/ready' "$TRACE"

# 回滚必须显式确认兼容，且不执行 migration。
if bash "$root/bin/rollback.sh" production "$version"; then exit 1; fi
: > "$TRACE"
bash "$root/bin/rollback.sh" production "$version" --compatible-schema
if grep -q 'db-prepare' "$TRACE"; then exit 1; fi
if grep -Eq 'pg_dump|pg_restore' "$TRACE"; then echo '正式回滚不应备份'; exit 1; fi
[[ ! -d $root/backups/production ]]
grep -q 'https://app.example.com/api/ready' "$TRACE"

# 已上线的版本停服失败时恢复原容器，不运行迁移。
: > "$TRACE"
if FAIL_AT=stop bash "$root/bin/deploy.sh" production "$version"; then exit 1; fi
grep -q 'start server web' "$TRACE" || { echo '停服失败未恢复旧容器'; exit 1; }

# 强制命令不能切换环境、注入其他命令或覆盖已登记的镜像。
gateway="$root/bin/gateway.sh"
: > "$TRACE"
if SSH_ORIGINAL_COMMAND="production $version" bash "$gateway" test; then exit 1; fi
if SSH_ORIGINAL_COMMAND="test $version; true" bash "$gateway" test; then exit 1; fi
[[ ! -s $TRACE ]]
next=${version%1}2
if SSH_ORIGINAL_COMMAND="test $next" FAIL_AT=migrate bash "$gateway" test; then exit 1; fi
[[ ! -f $root/releases/$next/test-passed ]]
if grep -q 'start server web' "$TRACE"; then exit 1; fi
SSH_ORIGINAL_COMMAND="test $next" bash "$gateway" test
[[ $(grep -c 'imagetools inspect' "$TRACE") == 3 ]]
[[ $(wc -l < "$root/releases/$next/images.env") -eq 3 ]]
[[ -f $root/releases/$next/test-passed ]]
echo '发布流程校验通过'

# 模拟磁盘不足，必须在停服前退出。
cat > "$root/bin/df" <<'MOCK'
#!/usr/bin/env bash
printf 'Filesystem blocks used available\nvolume 10000 9999 1 100%% /\n'
MOCK
chmod +x "$root/bin/df"
: > "$TRACE"
if bash "$root/bin/deploy.sh" test "$next"; then exit 1; fi
if grep -q 'stop web server' "$TRACE"; then exit 1; fi
mkdir -p "$root/backups/production"
for id in 1 2 3 4 5 6 7 8; do touch -t 20200101000"$id" "$root/backups/production/20200101T00000${id}Z.dump-00000$id"; done
touch "$root/backups/production/20200101T000008Z.dump-000008"
report=$(bash "$root/bin/storage.sh" --report)
[[ $report == *20200101T000001Z.dump-000001* && $report != *20200101T000008Z.dump-000008* && -f $root/backups/production/20200101T000001Z.dump-000001 ]]
