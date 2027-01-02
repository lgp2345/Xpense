"""只处理部署程序生成的备份和本项目发布清单中登记的本地镜像。"""
import re
import subprocess
import sys
import time
from pathlib import Path

root = Path(sys.argv[1])
apply = sys.argv[2] == "--daily"
release_id = re.compile(r"[0-9a-f]{40}-[0-9]+-[0-9]+")
archive = re.compile(r"[0-9]{8}T[0-9]{6}Z\.dump-[a-zA-Z0-9]{6}")
cutoff = time.time() - 7 * 86400


def newest(directory, pattern):
    files = (p for p in directory.glob("*")
             if not p.is_symlink() and p.is_file() and pattern.fullmatch(p.name))
    return sorted(files, key=lambda p: (p.stat().st_mtime_ns, p.name), reverse=True)


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).splitlines()


def removable_images(protected):
    repo = (root / "repository").read_text().strip()
    if not re.fullmatch(r"ghcr\.io/[a-z0-9._-]+/[a-z0-9._-]+", repo):
        raise ValueError("镜像仓库配置无效")
    keep, old = set(), set()
    for manifest in (root / "releases").glob("*/images.env"):
        version = manifest.parent.name
        if not release_id.fullmatch(version):
            continue
        entries = dict(line.split("=", 1) for line in manifest.read_text().splitlines())
        for service in ("server", "web", "migration"):
            ref = entries[service.upper() + "_IMAGE"]
            if not re.fullmatch(re.escape(repo + "-" + service) + r"@sha256:[0-9a-f]{64}", ref):
                raise ValueError("发布清单与仓库不匹配，已停止清理")
            (keep if version in protected else old).add(ref)
    local = dict(line.split() for line in docker(
        "image", "ls", "--digests", "--no-trunc", "--format", "{{.Repository}}@{{.Digest}} {{.ID}}"))
    containers = docker("container", "ls", "-aq")
    in_use = set(docker("container", "inspect", "--format", "{{.Image}}", *containers)) if containers else set()
    in_use.update(local[ref] for ref in keep if ref in local)
    return sorted(ref for ref in old - keep if ref in local and local[ref] not in in_use)


protected = set()
expired = [path for path in newest(root / "backups" / "production", archive)
           if path.stat().st_mtime < cutoff]
for env, releases in (("test", 2), ("production", 3)):
    protected.update(p.name for p in newest(root / env / "successful", release_id)[:releases])
    current = root / env / "current"
    if current.exists():
        version = current.read_text().strip()
        if not release_id.fullmatch(version):
            raise ValueError("当前版本编号无效，已停止清理")
        protected.add(version)
for version in protected:
    if not (root / "releases" / version / "images.env").is_file():
        raise ValueError("受保护版本缺少清单，已停止清理")

for ref in removable_images(protected):
    print("清理本地镜像" if apply else "旧镜像候选", ref)
    if apply:
        subprocess.run(["docker", "image", "rm", ref], check=True)
for path in expired:
    print("清理备份" if apply else "旧备份候选", path)
    if apply:
        path.unlink()
