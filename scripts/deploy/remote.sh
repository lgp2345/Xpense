#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

release=${2:-}
[[ $release =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]] || { echo '无效发布版本' >&2; exit 2; }
[[ ${SERVER_HOST:-} =~ ^[A-Za-z0-9.-]+$ && ${SERVER_USER:-} =~ ^[A-Za-z_][A-Za-z0-9_-]*$ ]] || {
  echo '服务器地址或用户无效' >&2; exit 2;
}
: "${SERVER_SSH_KEY:?未配置 SSH 密钥}"
: "${SERVER_SSH_KNOWN_HOSTS:?未配置 SSH 主机公钥}"

ssh_dir=$(mktemp -d)
trap 'rm -rf -- "$ssh_dir"' EXIT
printf '%s\n' "$SERVER_SSH_KEY" > "$ssh_dir/key"
printf '%s\n' "$SERVER_SSH_KNOWN_HOSTS" > "$ssh_dir/known_hosts"
ssh_command=(ssh -i "$ssh_dir/key" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$ssh_dir/known_hosts" -o ConnectTimeout=20 -o ServerAliveInterval=30 "$SERVER_USER@$SERVER_HOST")
[[ ${1:-} == test || ${1:-} == production ]] || exit 2
if [[ $1 == production || -n ${PUBLIC_ORIGIN:-} ]]; then
  [[ ${PUBLIC_ORIGIN:-} =~ ^https://[a-zA-Z0-9.-]+$ ]] || { echo '请配置 HTTPS PUBLIC_ORIGIN' >&2; exit 2; }
  curl -sS --max-time 15 -o /dev/null "$PUBLIC_ORIGIN/"
fi
"${ssh_command[@]}" "$1 $release"
if [[ -n ${PUBLIC_ORIGIN:-} ]]; then
  curl -fsS --max-time 15 --retry 2 "$PUBLIC_ORIGIN/api/ready" |
    jq -e '.code == "OK" and .data.ok == true and .data.database == "ready"' >/dev/null
  [[ $(curl -fsS --max-time 15 -o /dev/null -w '%{http_code}' "$PUBLIC_ORIGIN/") == 200 ]]
fi
