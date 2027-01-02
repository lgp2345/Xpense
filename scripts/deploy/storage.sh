#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
root=${XPENSE_DEPLOY_ROOT:-/opt/xpense}
bin=$(cd "$(dirname "$0")" && pwd)
read -r free used <<< "$(df -Pk "$root" | awk 'NR==2 {print $4, $5}')"
if (( ${used%\%} >= 80 || free < 5242880 )); then
  echo "警告：部署盘使用率 $used，剩余 $free KiB，请检查旧备份和镜像" >&2
fi
case ${1:-} in
  "")
    if (( free < 2097152 )); then
      echo '部署盘可用空间不足 2 GiB，停止发布' >&2
      exit 1
    fi
    exit 0 ;;
  --daily|--report) ;;
  *) exit 2 ;;
esac

# 与部署、回滚共用锁。只有新备份通过归档校验后才能清理。
exec 9>"$root/deploy.lock"
flock -w 1800 9
if [[ $1 == --daily ]]; then
  bash "$bin/backup.sh" production
fi
python3 "$bin/retention.py" "$root" "$1"
