import { randomUUID } from "node:crypto";
import { UnauthorizedException } from "@nestjs/common";
import { APP_PIPE } from "@nestjs/core";
import { type NestNodeApplication, NodeAdapter } from "@nestjs/platform-node";
import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createValidationPipe } from "../../common/validation/create-validation-pipe.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import { LogsController } from "./logs.controller.js";
import { LogsRepository } from "./logs.repository.js";
import { LogsService } from "./logs.service.js";

const repository = {
  list: vi.fn(() => ({ items: [] })),
  detail: vi.fn<() => object | null>(() => ({ id: randomUUID() })),
  trace: vi.fn(() => [{ id: randomUUID() }]),
  operations: vi.fn(() => ({ items: [] })),
  operation: vi.fn(() => ({ id: randomUUID() })),
};
let app: NestNodeApplication;
beforeAll(async () => {
  const module = await Test.createTestingModule({
    controllers: [LogsController],
    providers: [
      LogsService,
      { provide: LogsRepository, useValue: repository },
      { provide: APP_PIPE, useFactory: createValidationPipe },
    ],
  })
    .overrideGuard(SessionAuthGuard)
    .useValue({
      canActivate(context: import("@nestjs/common").ExecutionContext) {
        const req = context.switchToHttp().getRequest();
        const role = req.headers.authorization;
        if (!role) throw new UnauthorizedException();
        req.sessionContext = {
          accessScope: role.startsWith("org") ? "organization" : "platform",
          isSuperAdmin: role === "admin" || role === "org-admin",
        };
        return true;
      },
    })
    .compile();
  app = module.createNestApplication<NestNodeApplication>(new NodeAdapter(), { logger: false });
  await app.init();
});
afterAll(async () => {
  await app.close();
});
const get = (path: string, authorization = "admin") =>
  app.inject({ method: "GET", url: "/platform/logs/" + path, headers: { authorization } });
it.each([
  "list",
  "operations/list",
  "operations/detail?id=" + randomUUID(),
  "detail?id=" + randomUUID(),
  "trace?traceId=" + randomUUID(),
])("鉴权优先于查询 %s", async (path) => {
  vi.clearAllMocks();
  for (const [role, status] of [
    ["", 401],
    ["org-member", 403],
    ["member", 403],
  ] as const)
    expect((await get(path, role)).statusCode).toBe(status);
  for (const fn of Object.values(repository)) expect(fn).not.toHaveBeenCalled();
  for (const role of ["admin", "org-admin"]) {
    expect((await get(path, role)).statusCode).toBe(200);
  }
});
it("校验时间范围、分页和编号，缺失详情返回 404", async () => {
  expect((await get("list")).statusCode).toBe(200);
  expect((await get("list?category=sql&slow=true")).statusCode).toBe(200);
  for (const path of [
    "list?pageSize=501",
    "list?from=2026-12-02T00:00:00Z&to=2026-12-01T00:00:00Z",
    "detail?id=x",
  ])
    expect((await get(path)).statusCode).toBe(400);
  repository.detail.mockReturnValueOnce(null);
  expect((await get("detail?id=" + randomUUID())).statusCode).toBe(404);
});
