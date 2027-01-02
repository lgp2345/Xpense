#!/usr/bin/env bash
set -Eeuo pipefail
root=${XPENSE_DEPLOY_ROOT:-/opt/xpense}
[[ ${3:-} == --compatible-schema ]] || {
  echo '必须先确认数据库结构与旧版本兼容；用法: rollback.sh test|production RELEASE_ID --compatible-schema' >&2
  exit 2
}
release=${2:-}
[[ $release =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]] || exit 2
exec bash "$root/bin/deploy.sh" "${1:-}" "$release" --compatible-schema
