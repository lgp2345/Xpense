import { randomUUID } from "node:crypto";
import { permissionKeys, standardTemplates } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import type { SessionAuthContext } from "../../../common/auth/session-auth-context.js";
import { createOrganizationPostgresApp } from "../../../test/organization-postgres-app.js";
import { rentalTestDatabaseUrl } from "../../../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../../../test/rental-postgres-harness.js";
import { TokenService } from "../../auth/token.service.js";
import { AccessService } from "../../iam/access.service.js";

const url = rentalTestDatabaseUrl(process.env);
it.skipIf(!url)(
  "平台空间、组织权限及停用模板绑定校验",
  async () => {
    if (!url) throw Error("缺少测试库");
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations();
      const userId = randomUUID(),
        organizationId = randomUUID(),
        sessionId = randomUUID();
      await pg.client`insert into users(id,username,email,password_hash) values(${userId},'actor','actor@example.invalid','unused-test-hash')`;
      await pg.client`insert into organizations(id,name,created_by_user_id) values(${organizationId},'测试组织',${userId})`;
      const { app } = await createOrganizationPostgresApp(pg.db);
      try {
        const first = standardTemplates()[0];
        if (!first) throw Error("缺少模板");
        const draft = { ...first.draft, enabled: false, isDefault: false, sortOrder: 0 };
        const org: SessionAuthContext = {
          accessScope: "organization",
          userId,
          sessionId,
          organizationId,
          permissions: ["print_templates:create"],
          isSuperAdmin: true,
        };
        const platform: SessionAuthContext = {
          ...org,
          accessScope: "platform",
          organizationId: null,
          isSuperAdmin: true,
        };
        const auth = vi
          .spyOn(AccessService.prototype, "resolveSessionContext")
          .mockResolvedValue(org);
        const token = await app
          .get(TokenService)
          .signAccessToken({ userId, sessionId, organizationId });
        const call = (path: string, payload?: object) =>
          app.inject({
            url: `/api/${path}`,
            method: payload ? "POST" : "GET",
            headers: { authorization: `Bearer ${token}` },
            payload,
          });
        auth.mockResolvedValue({ ...org, isSuperAdmin: false, permissions: [...permissionKeys] });
        expect((await call("platform/print/templates/list")).statusCode).toBe(403);
        auth.mockResolvedValue(org);
        expect((await call("platform/print/templates/list")).statusCode).toBe(200);
        expect((await call("print/scenes/list")).statusCode).toBe(200);
        expect((await call("print/templates/list")).statusCode).toBe(403);
        const create = (input: object) => call("print/templates/create", input);
        const created = await create(draft);
        expect(created.statusCode).toBe(200);
        expect(Object.keys(created.json().data).sort()).toEqual(["id", "version"]);
        for (const patch of [{ enabled: true }, { sortOrder: 1 }, { source: created.json().data }])
          expect((await create({ ...draft, ...patch })).statusCode).toBe(403);
        auth.mockResolvedValue(platform);
        const sys = await call(
          "platform/print/templates/create",
          first.draft.isDefault ? { ...first.draft, expectedDefault: null } : first.draft,
        );
        expect(sys.statusCode).toBe(200);
        const target = { id: sys.json().data.id, expectedVersion: 1 };
        auth.mockResolvedValue({ ...org, permissions: [...permissionKeys] });
        expect((await call("print/templates/delete", target)).statusCode).toBe(403);
        expect((await call(`print/templates/detail?id=${target.id}`)).statusCode).toBe(200);
        expect(
          (
            await call("print/templates/update", {
              id: created.json().data.id,
              expectedVersion: 1,
              enabled: true,
            })
          ).statusCode,
        ).toBe(200);
        const unbound = { ...draft, fieldBindings: { tables: {} } };
        expect((await create(unbound)).statusCode).toBe(200);
        expect((await create({ ...unbound, enabled: true })).statusCode).toBe(400);
        const broken = structuredClone(draft);
        const node = broken.template.schemas.flat()[0];
        if (node) node.type = "unsupported";
        expect((await create(broken)).statusCode).toBe(400);
        expect((await create({ ...draft, organizationId })).statusCode).toBe(400);
        auth.mockResolvedValue(platform);
        expect((await call("platform/print/templates/delete", target)).statusCode).toBe(200);
      } finally {
        vi.restoreAllMocks();
        await app.close();
      }
    });
  },
  30000,
);
