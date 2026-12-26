import { Logger } from "@nestjs/common";
import { type PermissionKey, standardTemplates } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { seedPrintTemplates } from "../../db/seed-print-templates.js";
import { createOrganizationPostgresApp } from "../../test/organization-postgres-app.js";
import { rentalTestDatabaseUrl } from "../../test/rental-postgres-corpus.js";
import { insertRentalPostgresFixture } from "../../test/rental-postgres-fixtures.js";
import { withRentalPostgres } from "../../test/rental-postgres-harness.js";
import { TokenService } from "../auth/token.service.js";
import { AccessService } from "../iam/access.service.js";
import { BillsReadService } from "../rental/bills-read.service.js";
import { RenderService } from "./render/render.service.js";

const url = rentalTestDatabaseUrl(process.env);
it.skipIf(!url)(
  "账单双权限、模板版本和真实 HTTP 二进制响应，不写收退流水",
  async () => {
    if (!url) throw Error("缺少测试库");
    await withRentalPostgres(url, async (pg) => {
      await pg.applyMigrations();
      const { auth, ids, userId } = await insertRentalPostgresFixture(pg.db);
      const other = await insertRentalPostgresFixture(pg.db);
      await pg.db.transaction((tx) => seedPrintTemplates(tx, userId));
      const { app } = await createOrganizationPostgresApp(pg.db);
      try {
        const errors = vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
        const warnings = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
        const logs = vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
        const token = await app.get(TokenService).signAccessToken(auth);
        const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
        const identity = vi.spyOn(AccessService.prototype, "resolveSessionContext");
        const login = (...permissions: PermissionKey[]) =>
          identity.mockResolvedValue({ ...auth, permissions, accessScope: "organization" });
        const sceneCode = "rental.bill.collection";
        const available = (id = ids.january) =>
          app.inject({
            method: "GET",
            url: `/api/print/templates/available?sceneCode=${sceneCode}&businessId=${id}`,
            headers,
          });
        for (const grant of [
          "rental_bills:read",
          "rental_bills:print",
          "print_templates:read",
        ] as const) {
          login(grant);
          expect((await available()).statusCode).toBe(403);
        }
        login("rental_bills:read", "rental_bills:print");
        expect((await available(other.ids.january)).statusCode).toBe(404);
        expect((await available(ids.deposit)).statusCode).toBe(400);
        const result = await available();
        expect(result.statusCode).toBe(200);
        expect(result.body).not.toContain("fieldBindings");
        const template = standardTemplates()[0];
        if (!template) throw Error("缺少模板");
        expect(result.json().data.preferredTemplate.id).toBe(template.id);
        const query = {
          sceneCode,
          businessId: ids.january,
          templateId: template.id,
          expectedVersion: 1,
        };
        const request = (payload: object) =>
          app.inject({ method: "POST", url: "/api/print/preview", headers, payload });
        const render = vi.spyOn(app.get(RenderService), "render");
        expect((await request({ ...query, expectedVersion: 2 })).statusCode).toBe(409);
        expect((await request({ ...query, amount: 0 })).statusCode).toBe(400);
        vi.spyOn(app.get(BillsReadService), "detail").mockRejectedValueOnce(
          new Error("资金读取失败"),
        );
        expect((await request(query)).statusCode).toBe(500);
        expect(render).not.toHaveBeenCalled();
        expect(errors).toHaveBeenCalledWith(
          expect.objectContaining({ route: "/api/print/preview", statusCode: 500 }),
        );
        expect(JSON.stringify(errors.mock.calls)).not.toContain("资金读取失败");
        await app.listen(0, "127.0.0.1");
        const endpoint = new URL("/api/print/preview", await app.getUrl());
        const preview = (input: object) =>
          fetch(endpoint, { method: "POST", headers, body: JSON.stringify(input) });
        const invalid = await preview({ ...query, expectedVersion: 3 });
        expect(invalid.status).toBe(409);
        expect(invalid.headers.get("content-type")).toContain("application/json");
        await invalid.json();
        const pdf = await preview(query);
        expect(pdf.status).toBe(200);
        expect(pdf.headers.get("content-type")).toMatch(/^application\/pdf/);
        expect(pdf.headers.get("cache-control")).toBe("private, no-store");
        expect(pdf.headers.get("x-request-id")).toBeTruthy();
        const events = [...logs.mock.calls, ...warnings.mock.calls].map(([event]) => event);
        expect(events).toContainEqual(
          expect.objectContaining({
            route: "/api/print/preview",
            statusCode: 200,
            request: { state: "disabled" },
            response: { state: "disabled" },
          }),
        );
        expect(JSON.stringify(events)).not.toMatch(/%PDF-|fieldBindings/);
        expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
        expect((await pg.client`select count(*)::int as n from rental_cash_entries`)[0]?.n).toBe(0);
      } finally {
        vi.restoreAllMocks();
        await app.close();
      }
    });
  },
  30000,
);
