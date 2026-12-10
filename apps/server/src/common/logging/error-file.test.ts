import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ErrorFile } from "./error-file.js";

it("按日轮转，重启清理过期文件且不触碰其他文件", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xp-logs-"));
  try {
    await writeFile(join(dir, "keep.txt"), "keep");
    await new ErrorFile(dir, 30, 1).append("first", new Date("2026-01-01"));
    await new ErrorFile(dir, 30, 1).append("second", new Date("2026-02-02"));
    const files = await readdir(dir);
    expect(files).toHaveLength(2);
    expect(
      await readFile(join(dir, files.find((name) => name.endsWith(".jsonl")) ?? ""), "utf8"),
    ).toBe("second\n");
    expect(files).toContain("keep.txt");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
it("空间不足先回收旧文件，超大条目不能清空现有日志", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xp-logs-"));
  try {
    const file = new ErrorFile(dir, 30, 1);
    await file.append("a".repeat(700000));
    await file.append("b".repeat(700000));
    await expect(file.append("x".repeat(1100000))).rejects.toThrow();
    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    expect((await readFile(join(dir, files[0] ?? ""), "utf8")).length).toBe(700001);
    await expect(new ErrorFile(join(dir, files[0] ?? ""), 30, 1).append("fail")).rejects.toThrow();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
