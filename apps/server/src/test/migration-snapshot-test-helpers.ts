import { readdir, readFile } from "node:fs/promises";
import { reconstruct } from "drizzle-kit/api-postgres";

/** 通过 Drizzle Kit 还原指定历史迁移的完整 v9 快照，保留旧测试对全部 DDL 的断言。 */
export async function readMigrationSnapshot(directoryName: string) {
  const migrations = new URL("../db/migrations/", import.meta.url);
  const entries = await readdir(migrations, { withFileTypes: true });
  const files: Record<string, unknown> = {};
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    files[entry.name] = JSON.parse(
      await readFile(new URL(`${entry.name}/snapshot.json`, migrations), "utf8"),
    );
  }
  const target = files[directoryName];
  if (!target || typeof target !== "object" || !("id" in target) || typeof target.id !== "string") {
    throw new Error(`Missing migration snapshot: ${directoryName}`);
  }
  return reconstruct(files, target.id);
}
