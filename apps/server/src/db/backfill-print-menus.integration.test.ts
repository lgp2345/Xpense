import { randomUUID } from "node:crypto";
import { permissionKeys } from "@xpense/shared";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { type MenuTemplateInsert } from "../modules/iam/menu-template.js";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";
import { backfillPrintMenus, fillOrganizationPrintMenus } from "./backfill-print-menus.js";
import { menus, organizations, permissions } from "./schema.js";

it("重复补齐保留自定义名称、排序与上级，缺少账单页面只报告未补项", async () => {
  const rows: (MenuTemplateInsert & { id: number })[] = [];
  const run = () =>
    fillOrganizationPrintMenus("org", rows, {
      async insertMenu(row) {
        const id = rows.length + 1;
        rows.push({ ...row, id });
        return id;
      },
    });
  expect(await run()).toContain("rental-bills.print");
  expect(rows).toHaveLength(6);
  const root = rows.find((r) => r.type === "directory");
  if (!root) throw Error("目录缺失");
  root.name = "自定义";
  root.sortOrder = 86;
  const before = structuredClone(rows);
  await run();
  expect(rows).toEqual(before);
});
const url = rentalTestDatabaseUrl(process.env);
it.skipIf(!url)(
  "存量组织在事务中两次补齐不重复，保留账单菜单",
  async () => {
    if (!url) throw Error("缺少隔离测试库");
    await withRentalPostgres(url, async ({ client, db, applyMigrations }) => {
      await applyMigrations();
      const user = randomUUID(),
        organizationId = randomUUID();
      await client`insert into users(id,username,email,password_hash) values(${user},'actor','actor@example.invalid','unused-test-hash')`;
      await db
        .insert(organizations)
        .values({ id: organizationId, name: "测试组织", createdByUserId: user });
      await db
        .insert(permissions)
        .values(permissionKeys.map((key) => ({ key, name: key, resource: key, action: key })))
        .onConflictDoNothing();
      await db.insert(menus).values({
        organizationId,
        type: "menu",
        routeKey: "RentalBills",
        permissionCode: "rental_bills:read",
        name: "自定义账单",
        sortOrder: 81,
        isVisible: true,
        isExternal: false,
        keepAlive: false,
      });
      const read = () =>
        db.select().from(menus).where(eq(menus.organizationId, organizationId)).orderBy(menus.id);
      await db.transaction(backfillPrintMenus);
      const before = await read();
      expect(before).toHaveLength(8);
      expect(before[0]).toMatchObject({ name: "自定义账单", sortOrder: 81 });
      expect(before.find((r) => r.permissionCode === "rental_bills:print")?.parentId).toBe(
        before[0]?.id,
      );
      await db.transaction(backfillPrintMenus);
      expect(await read()).toEqual(before);
    });
  },
  30000,
);
