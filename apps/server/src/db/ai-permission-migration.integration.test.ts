import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { aiBillingPermissions } from "@xpense/shared";
import { describe, expect, it } from "vitest";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";

const url = rentalTestDatabaseUrl({ ...process.env, DATABASE_URL: undefined });
const migration = "20261229230432_ai_permissions_and_menus";
describe.skipIf(!url)("AI 菜单与权限增量", () => {
  it("重复执行只为系统角色补齐授权，保留旧菜单、已有授权与同名自定义角色", async () => {
    if (!url) throw new Error("缺少隔离库");
    await withRentalPostgres(url, async ({ client, applyMigrations }) => {
      await applyMigrations("20261213045251_chat_trace");
      const userId = randomUUID(),
        orgId = randomUUID(),
        otherOrg = randomUUID(),
        owner = randomUUID(),
        admin = randomUUID(),
        custom = randomUUID();
      await client`INSERT INTO users(id,username,password_hash) VALUES (${userId},'user','unused')`;
      await client`INSERT INTO organizations(id,name,created_by_user_id) VALUES (${orgId},'one',${userId}),(${otherOrg},'two',${userId})`;
      await client`INSERT INTO roles(id,organization_id,key,name,is_system) VALUES
      (${owner},NULL,'owner','owner',true),(${admin},NULL,'admin','admin',true),
      (${custom},${orgId},'admin','custom',false),
      (gen_random_uuid(),NULL,'owner','non-system',false),
      (gen_random_uuid(),${otherOrg},'owner','org-scoped',true)`;
      await client`INSERT INTO permissions(key,name,resource,action) VALUES
      ('ai_usage:read','旧名','ai_usage','read'),('legacy:read','已授权','legacy','read')`;
      await client`INSERT INTO role_permissions(role_id,permission_id)
      SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE p.key='legacy:read'`;
      await client`INSERT INTO menus(organization_id,type,name,is_visible,sort_order) VALUES (${orgId},'directory','AI 用量管理',true,91)`;
      await client`INSERT INTO menus(organization_id,parent_id,type,name,route_key,permission_code,is_external,is_visible,keep_alive,sort_order)
      SELECT organization_id,id,'menu','保留原名','AiUsage','ai_usage:read',false,false,true,92 FROM menus WHERE organization_id=${orgId}`;
      const original = await client`SELECT * FROM menus WHERE organization_id=${orgId} ORDER BY id`;
      const { folder } = await applyMigrations(migration);
      const menus = await client`SELECT * FROM menus ORDER BY id`;
      expect(menus).toHaveLength(12);
      expect(menus.slice(0, 2)).toEqual(original);
      expect(await client`SELECT name FROM permissions WHERE key='ai_usage:read'`).toEqual([
        { name: "旧名" },
      ]);
      const readGrants = () =>
        client`SELECT role_id, p.key FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id ORDER BY role_id,p.key`;
      const grants = await readGrants();
      for (const id of [owner, admin])
        expect(grants.filter((row) => row.role_id === id).map((row) => row.key)).toEqual(
          [...aiBillingPermissions, "legacy:read"].sort(),
        );
      expect(
        grants
          .filter((row) => row.role_id !== owner && row.role_id !== admin)
          .map((row) => row.key),
      ).toEqual(["legacy:read", "legacy:read", "legacy:read"]);
      // 从已通过迁移清单哈希校验的临时脚本重复执行实际 SQL，验证每条语句可重入。
      const script = await readFile(join(folder, migration, "migration.sql"), "utf8");
      for (const sql of script.split("--> statement-breakpoint")) await client.unsafe(sql);
      expect(await readGrants()).toEqual(grants);
      expect(await client`SELECT * FROM menus ORDER BY id`).toEqual(menus);
    });
  });
});
