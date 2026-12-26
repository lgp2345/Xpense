import { randomUUID } from "node:crypto";
import { permissionKeys, standardTemplates } from "@xpense/shared";
import { expect, it } from "vitest";
import { DatabaseTransactionService } from "../../../db/database-transaction.service.js";
import { rentalTestDatabaseUrl } from "../../../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../../../test/rental-postgres-harness.js";
import { TemplateRepository } from "./template.repository.js";
import type { Scope } from "./template-scope.js";
import { TemplateWriteService } from "./template-write.service.js";

const url = rentalTestDatabaseUrl(process.env);
it.skipIf(!url)(
  "双连接并发抢默认、同版本编辑、跨组织隔离和跨场景回滚",
  async () => {
    if (!url) throw Error("缺少测试库");
    await withRentalPostgres(url, async ({ db, client, applyMigrations, connect }) => {
      await applyMigrations();
      const actorUserId = randomUUID();
      const org = randomUUID();
      await client`insert into users(id,username,email,password_hash) values(${actorUserId},'writer','writer@example.invalid','unused-test-hash')`;
      await client`insert into organizations(id,name,created_by_user_id) values(${org},'隔离组织',${actorUserId})`;
      const scope: Scope = {
        actorUserId,
        organizationId: org,
        space: "organization",
        permissions: permissionKeys,
      };
      const platform: Scope = { ...scope, space: "platform", organizationId: null };
      const read = new TemplateRepository(db);
      const left = new TemplateWriteService(new DatabaseTransactionService(db));
      const right = new TemplateWriteService(new DatabaseTransactionService((await connect()).db));
      const [first, second] = standardTemplates();
      if (!first || !second) throw Error("缺少模板");
      const draft = { ...first.draft, isDefault: false };
      const sys = await left.write(platform, {
        action: "create",
        input: { ...draft, isDefault: true, expectedDefault: null },
      });
      await expect(
        left.write(scope, { action: "delete", input: { id: sys.id, expectedVersion: 1 } }),
      ).rejects.toMatchObject({ status: 403 });
      const a = await left.write(scope, { action: "create", input: { ...draft, source: sys } });
      const b = await left.write(scope, { action: "create", input: draft });
      const c = await left.write(scope, { action: "create", input: draft });
      await expect(
        read.detail({ ...scope, organizationId: randomUUID() }, a.id),
      ).rejects.toMatchObject({ status: 404 });
      await expect(read.detail(platform, a.id)).rejects.toMatchObject({ status: 404 });
      const query = { page: 2, pageSize: 1, sceneCode: draft.sceneCode, businessId: randomUUID() };
      expect((await read.available(org, query)).preferredTemplate?.id).toBe(sys.id);
      async function race(ids: string[], patch: object) {
        let release = () => {};
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        const work = [left, right].map(async (service, i) => {
          await gate;
          const id = ids[i];
          if (!id) throw Error("缺 ID");
          return service.write(scope, {
            action: "update",
            input: { id, expectedVersion: 1, ...patch },
          });
        });
        release();
        const results = await Promise.allSettled(work);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect(results.find((r) => r.status === "rejected")?.reason).toMatchObject({ status: 409 });
        const winner = results.find((r) => r.status === "fulfilled");
        if (!winner) throw Error("无成功结果");
        return winner.value;
      }
      const initial = await race([a.id, b.id], { isDefault: true, expectedDefault: null });
      const other = initial.id === a.id ? b : a;
      const winner = await race([other.id, c.id], { isDefault: true, expectedDefault: initial });
      expect((await read.detail(scope, initial.id)).version).toBe(3);
      const available = await read.available(org, query);
      expect(available.items.map((t) => t.id)).not.toContain(winner.id);
      expect(available.preferredTemplate?.id).toBe(winner.id);
      expect((await read.list(scope, { ...query, name: "无匹配" })).currentDefault).toEqual(winner);
      const edit = await left.write(scope, { action: "create", input: draft });
      await race([edit.id, edit.id], { sortOrder: 12 });
      // 在取消旧默认后的插入阶段强制触发数据库异常。
      await client`alter table print_templates add constraint fail_test_insert check (sort_order <> 888)`;
      await expect(
        left.write(scope, {
          action: "create",
          input: { ...draft, isDefault: true, expectedDefault: winner, sortOrder: 888 },
        }),
      ).rejects.toMatchObject({ cause: { code: "23514", constraint_name: "fail_test_insert" } });
      expect((await read.detail(scope, winner.id)).isDefault).toBe(true);
      await left.write(scope, {
        action: "update",
        input: {
          id: winner.id,
          expectedVersion: winner.version,
          ...second.draft,
          expectedDefault: null,
        },
      });
      expect((await read.list(scope, query)).currentDefault).toBeNull();
      await left.write(platform, { action: "delete", input: { id: sys.id, expectedVersion: 1 } });
      await expect(
        left.write(scope, { action: "create", input: { ...draft, source: sys } }),
      ).rejects.toMatchObject({ status: 409 });
      expect((await read.detail(scope, a.id)).id).toBe(a.id);
    });
  },
  30000,
);
