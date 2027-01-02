"""仅使用临时文件和模拟 Docker 测试定时维护。"""
import os
import subprocess
import tempfile
import time
from pathlib import Path

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    scripts = Path(__file__).resolve().parent
    env = {**os.environ, "XPENSE_DEPLOY_ROOT": temp, "PATH": temp + ":" + os.environ["PATH"]}
    repo = "ghcr.io/example/xpense"
    (root/"repository").write_text(repo)
    trace = root/"trace"
    for name, script in {
        "flock": "exit 0",
        "df": "echo header; echo 'disk 100000000 80000000 20000000 80% /'",
        "docker": '''
echo "$*" >> "$XPENSE_DEPLOY_ROOT/trace"
case "$*" in
  *pg_dump*) echo archive; test -z "$FAIL_BACKUP" ;;
  *pg_restore*) cat >/dev/null ;;
  "container ls"*) echo running ;;
  "container inspect"*) echo image7 ;;
  "image ls"*) for i in 1 2 3 4 5 6 7 8; do
    printf 'ghcr.io/example/xpense-server@sha256:%064d image%d\\n' "$i" "$i"
    done ;;
  "image rm "*) exit 0 ;;
  *) exit 1 ;;
esac'''
    }.items():
        path = root/name
        path.write_text("#!/bin/bash\n"+script)
        path.chmod(0o700)

    def run(mode, **settings):
        return subprocess.run(["bash", str(scripts/"storage.sh"), mode], env={**env, **settings},
                              text=True, capture_output=True)

    now = time.time()
    for stage in ("test", "production"):
        folder = root/"backups"/stage
        folder.mkdir(parents=True)
        for i in range(1, 10):
            file = folder/f"2026010{i}T030000Z.dump-00000{i}"
            file.write_text("archive")
            os.utime(file, (now-i*86400*10,)*2)
        (folder/"private.dump-ignore").touch()
        (root/stage/"successful").mkdir(parents=True)
    for i in range(1, 9):
        version = "a"*40+f"-{i}-1"
        release = root/"releases"/version
        release.mkdir(parents=True)
        (release/"images.env").write_text("".join(
            f"{service.upper()}_IMAGE={repo}-{service}@sha256:{i:064d}\n"
            for service in ("server","web","migration")))
        stage = "test" if i in (1,2,6,7,8) else "production"
        marker = root/stage/"successful"/version
        marker.touch()
        os.utime(marker, (now-i*86400,)*2)
        if i == 6:
            (root/stage/"current").write_text(version)
    result = run("--daily", FAIL_BACKUP="1")
    assert result.returncode != 0, "备份失败时必须中止清理"
    assert len(list((root/"backups/test").glob("*.dump-*"))) == 10
    result = run("--report")
    assert result.returncode == 0 and "80%" in result.stderr, result.stderr
    assert "image rm" not in trace.read_text()
    result = run("--daily")
    assert result.returncode == 0, result.stderr
    removed = [line for line in trace.read_text().splitlines() if line.startswith("image rm")]
    assert removed == [f"image rm {repo}-server@sha256:{8:064d}"], removed
    for stage, count in (("test",9), ("production",1)):
        folder = root/"backups"/stage
        assert len(list(folder.glob("2*.dump-*"))) == count
        assert (folder/"private.dump-ignore").exists()
    assert "xpense_prod" in trace.read_text() and "xpense_test" not in trace.read_text()
    print("每日备份、保留数量、当前版本、容器保护和磁盘预警通过")

    # 七天内同一天生成的多份归档都保留，超过七天的归档清理。
    folder = root/"backups"/"production"
    for i in range(1, 10):
        file = folder/f"2026020{i}T030000Z.dump-00000{i}"
        file.write_text("recent")
        age = 7*86400 - 600 if i == 1 else i*3600
        os.utime(file, (now-age,)*2)
    expired = folder/"20260210T030000Z.dump-000010"
    expired.write_text("expired")
    os.utime(expired, (now-7*86400-600,)*2)
    result = run("--daily")
    assert result.returncode == 0, result.stderr
    assert not expired.exists()
    assert len(list(folder.glob("202602*.dump-*"))) == 9
    assert not (folder/"20260104T030000Z.dump-000004").exists()
    print("正式环境 7 天保留窗口通过")
