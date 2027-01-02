#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

root=${XPENSE_DEPLOY_ROOT:-/opt/xpense}
mode=${3:-deploy}
case ${1:-} in
  test) export XPENSE_ENV=test APP_DB_NAME=xpense_test APP_WEB_PORT=8081 APP_SUBNET=81 API_CPUS=0.5 API_MEMORY=512m ;;
  production) export XPENSE_ENV=production APP_DB_NAME=xpense_prod APP_WEB_PORT=8082 APP_SUBNET=82 API_CPUS=1.0 API_MEMORY=1g ;;
  *) echo '用法: deploy.sh test|production RELEASE_ID [--compatible-schema]' >&2; exit 2 ;;
esac
release=${2:-}
[[ $release =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]] || { echo '无效发布版本' >&2; exit 2; }
[[ $mode == deploy || $mode == --compatible-schema ]] || exit 2
release_dir="$root/releases/$release"
env_dir="$root/$XPENSE_ENV"
export XPENSE_ENV_FILE="$env_dir/.env"
[[ -f $XPENSE_ENV_FILE && -f $release_dir/images.env && -f $release_dir/compose.prod.yaml ]] || {
  echo '环境文件或发布文件缺失' >&2; exit 1;
}
# 正式环境只能使用测试环境确实部署成功的同一份发布包。
if [[ $XPENSE_ENV == production && ! -f $release_dir/test-passed ]]; then
  echo '该版本尚未在测试环境部署成功' >&2; exit 1
fi
if [[ $mode == --compatible-schema && ! -f $env_dir/successful/$release ]]; then
  echo '只能回滚至本环境曾经成功部署的版本' >&2; exit 1
fi

# 两套应用共享数据库实例，串行执行发布，避免同时迁移/备份。
exec 9>"$root/deploy.lock"
flock -n 9 || { echo '已有部署正在执行，请稍后重试' >&2; exit 1; }
compose=(docker compose --project-name "xpense-$XPENSE_ENV" --env-file "$XPENSE_ENV_FILE" --env-file "$release_dir/images.env" -f "$release_dir/compose.prod.yaml")

"${compose[@]}" --profile migration config --quiet
origin=$("${compose[@]}" config --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["services"]["server"]["environment"]["WEB_ORIGIN"])')
host=
if [[ $origin =~ ^https://([a-zA-Z0-9.-]+)$ ]]; then
  host=${BASH_REMATCH[1]}
  # 先确认域名证书有效，首次部署时站点可返回 502。
  curl -sS --max-time 10 --resolve "$host:443:127.0.0.1" -o /dev/null "$origin/"
elif [[ $XPENSE_ENV != test || $origin != http://localhost:8081 ]]; then
  echo '正式环境需要 HTTPS 域名，测试环境也可使用 http://localhost:8081' >&2
  exit 1
fi

bash "$root/bin/storage.sh"
"${compose[@]}" pull server web
if [[ $mode == deploy ]]; then
  "${compose[@]}" --profile migration pull db-prepare
fi
bash "$root/bin/storage.sh"
running=$("${compose[@]}" ps --status running --services)
local_url="http://127.0.0.1:$APP_WEB_PORT"
phase=before
recover() {
  local status=$?
  trap - EXIT
  if [[ $phase == before && -f $env_dir/current ]] &&
    grep -qx server <<< "$running" && grep -qx web <<< "$running"; then
    echo '迁移前失败，尝试启动原容器' >&2
    if "${compose[@]}" start server web &&
      curl -fsS --retry 12 --retry-connrefused --retry-delay 3 --max-time 10 "$local_url/api/ready" >/dev/null; then
      echo '原服务已恢复，本次发布失败' >&2
      exit "$status"
    fi
  fi
  echo '部署失败，需核实数据库和服务状态后人工恢复' >&2
  "${compose[@]}" stop web server || true
  exit "$status"
}
trap recover EXIT
trap 'exit 130' INT TERM HUP
"${compose[@]}" stop web server

phase=migration
if [[ $mode == deploy ]]; then
  "${compose[@]}" run --rm --no-deps db-prepare
fi
"${compose[@]}" up -d --no-build --wait --wait-timeout 180 server web
curl -fsS --max-time 15 "$local_url/api/ready" >/dev/null
curl -fsS --max-time 15 "$local_url/" >/dev/null
if [[ -n ${host:-} ]]; then
  # 从本机穿过宿主机 TLS 站点，避免依赖云服务器公网回环。
  curl -fsS --max-time 15 --resolve "$host:443:127.0.0.1" "$origin/api/ready" |
    python3 -c 'import json,sys; d=json.load(sys.stdin)["data"]; sys.exit(0 if d.get("ok") is True and d.get("database")=="ready" else 1)'
  [[ $(curl -fsS --max-time 15 --resolve "$host:443:127.0.0.1" -o /dev/null -w '%{http_code}' "$origin/") == 200 ]]
fi

mkdir -p "$env_dir/successful"
touch "$env_dir/successful/$release"
printf '%s\n' "$release" > "$env_dir/current.tmp"
mv "$env_dir/current.tmp" "$env_dir/current"
if [[ $XPENSE_ENV == test && $mode == deploy ]]; then
  touch "$release_dir/test-passed"
fi
trap - EXIT INT TERM HUP
printf '部署成功: %s %s\n' "$XPENSE_ENV" "$release"
