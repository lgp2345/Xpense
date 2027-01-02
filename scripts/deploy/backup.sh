#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

root=${XPENSE_DEPLOY_ROOT:-/opt/xpense}
[[ ${1:-} == production ]] || { echo '仅支持正式库备份，用法: backup.sh production' >&2; exit 2; }
database=xpense_prod

mkdir -p "$root/backups/$1"
backup=$(mktemp "$root/backups/$1/.partial-XXXXXX")
trap 'rm -f -- "$backup"' EXIT
compose=(docker compose --env-file "$root/database/.env" -f "$root/database/compose.yaml")
"${compose[@]}" exec -T postgres sh -ec 'pg_dump -Fc -U "$POSTGRES_USER" -d "$1"' sh "$database" > "$backup"
# 校验归档目录，防止将失败或空的备份标记为完成。
"${compose[@]}" exec -T postgres pg_restore -l < "$backup" > /dev/null
final="$root/backups/$1/$(date -u +%Y%m%dT%H%M%SZ).dump-${backup##*-}"
ln "$backup" "$final"
printf '备份完成: %s\n' "$final"
