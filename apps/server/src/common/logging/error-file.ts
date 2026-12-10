import { constants } from "node:fs";
import { mkdir, open, readdir, stat, unlink } from "node:fs/promises";
import { join } from "node:path";

const owned = /^xpense-error-(\d{4}-\d{2}-\d{2})-(\d{6})\.jsonl$/;

/** 每个实例使用独立目录，单消费者串行写入，只清理本服务命名的普通文件。 */
export class ErrorFile {
  constructor(
    private readonly dir: string,
    private readonly days: number,
    private readonly maxMB: number,
  ) {}
  async maintain(now = new Date(), reserve = 0) {
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    const cutoff = new Date(now.getTime() - this.days * 86400000).toISOString().slice(0, 10);
    const files: { name: string; size: number }[] = [];
    let total = 0;
    for (const entry of await readdir(this.dir, { withFileTypes: true })) {
      if (!entry.isFile() || !owned.test(entry.name)) continue;
      const path = join(this.dir, entry.name);
      if (entry.name.slice(13, 23) <= cutoff) {
        await unlink(path);
        continue;
      }
      const { size } = await stat(path);
      files.push({ name: entry.name, size });
      total += size;
    }
    files.sort((a, b) => a.name.localeCompare(b.name));
    while (total + reserve > this.maxMB * 1024 * 1024 && files.length) {
      const oldest = files.shift();
      if (!oldest) break;
      await unlink(join(this.dir, oldest.name));
      total -= oldest.size;
    }
    return files.at(-1);
  }
  async append(line: string, now = new Date()) {
    const bytes = Buffer.byteLength(line) + 1;
    if (bytes > this.maxMB * 1024 * 1024) throw Error("日志超过文件预算");
    const latest = await this.maintain(now, bytes);
    const prefix = "xpense-error-" + now.toISOString().slice(0, 10) + "-";
    const same = latest?.name.startsWith(prefix);
    const index =
      same && latest
        ? Number(owned.exec(latest.name)?.[2]) + (latest.size + bytes > 10 * 1024 * 1024 ? 1 : 0)
        : 0;
    const file = await open(
      join(this.dir, prefix + String(index).padStart(6, "0") + ".jsonl"),
      constants.O_CREAT | constants.O_APPEND | constants.O_WRONLY | constants.O_NOFOLLOW,
      0o600,
    );
    try {
      await file.writeFile(line + "\n");
    } finally {
      await file.close();
    }
  }
}
