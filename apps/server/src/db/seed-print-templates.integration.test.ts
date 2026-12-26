import { randomUUID } from "node:crypto";
import { standardTemplates } from "@xpense/shared";
import { eq, isNull } from "drizzle-orm";
import { expect, it } from "vitest";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";
import { printTemplates as t } from "./schema.js";
import { seedPrintTemplates } from "./seed-print-templates.js";

const url = rentalTestDatabaseUrl(process.env);
it.skipIf(!url)(
  "首次创建两份系统模板，重跑保留现有默认、编辑及软删除",
  async () => {
    if (!url) throw Error("缺少测试库");
    await withRentalPostgres(url, async ({ client, db, applyMigrations }) => {
      await applyMigrations();
      const user = randomUUID();
      await client`insert into users(id,username,email,password_hash) values(${user},'actor','actor@example.invalid','unused-test-hash')`;
      const seed = () => db.transaction((tx) => seedPrintTemplates(tx, user));
      const [first, second] = standardTemplates();
      if (!first || !second) throw Error("缺少联单");
      await seed();
      const rows = await db.select().from(t);
      expect(rows).toHaveLength(2);
      for (const row of rows)
        expect(row).toMatchObject({
          organizationId: null,
          enabled: true,
          isDefault: true,
          createdByUserId: user,
          updatedByUserId: user,
        });
      await db.update(t).set({ name: "管理员已编辑" }).where(eq(t.id, first.id));
      await db
        .update(t)
        .set({ deletedAt: new Date(), isDefault: false, enabled: false })
        .where(eq(t.id, second.id));
      await seed();
      expect((await db.select().from(t).where(isNull(t.deletedAt))).map((r) => r.name)).toEqual([
        "管理员已编辑",
      ]);
      await db.update(t).set({ id: randomUUID() }).where(eq(t.id, first.id));
      await seed();
      expect(await db.select().from(t).where(eq(t.id, first.id))).toMatchObject([
        { enabled: true, isDefault: false },
      ]);
      expect(await db.select().from(t).where(eq(t.isDefault, true))).toMatchObject([
        { name: "管理员已编辑" },
      ]);
    });
  },
  30000,
);
