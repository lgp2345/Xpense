#!/usr/bin/env bash
# 由 authorized_keys 固定环境，远端只能提交版本号，不能上传脚本或 Compose。
set -Eeuo pipefail
umask 077
[[ ${1:-} == test || ${1:-} == production ]] || exit 2
[[ ${SSH_ORIGINAL_COMMAND:-} =~ ^(test|production)\ ([0-9a-f]{40}-[0-9]+-[0-9]+)$ ]] || exit 2
[[ ${BASH_REMATCH[1]} == "$1" ]] || exit 2
release=${BASH_REMATCH[2]}
root=${XPENSE_DEPLOY_ROOT:-/opt/xpense}
dir="$root/releases/$release"
if [[ $1 == test ]]; then
  exec 8>"$root/register.lock"
  flock -n 8
  mkdir -p "$dir"
  if [[ ! -f $dir/images.env ]]; then
    repository=$(<"$root/repository")
    [[ $repository =~ ^ghcr\.io/[a-z0-9._-]+/[a-z0-9._-]+$ ]] || exit 2
    # 仅从管理员指定的仓库解析一次，重试和正式发布复用相同摘要。
    for service in server web migration; do
      image="$repository-$service"
      digest=$(docker buildx imagetools inspect "$image:$release" | awk '$1=="Digest:" && !seen++ {print $2}')
      [[ $digest =~ ^sha256:[0-9a-f]{64}$ ]] || exit 1
      printf '%s_IMAGE=%s@%s\n' "$(printf %s "$service" | tr a-z A-Z)" "$image" "$digest"
    done > "$dir/images.tmp"
    cp "$root/bin/compose.prod.yaml" "$dir/compose.prod.yaml"
    mv "$dir/images.tmp" "$dir/images.env"
  fi
  exec 8>&-
fi
exec bash "$root/bin/deploy.sh" "$1" "$release"
