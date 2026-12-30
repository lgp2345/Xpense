import { Body, Controller, Get, HttpCode, Post, UseGuards } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { type NestNodeApplication, NodeAdapter } from "@nestjs/platform-node";
import { Test } from "@nestjs/testing";
import { permissionKeys } from "@xpense/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { AllExceptionsFilter } from "../../common/filters/all-exceptions.filter.js";
import { createValidationPipe } from "../../common/validation/create-validation-pipe.js";
import { TokenService } from "../auth/token.service.js";
import { AccessRepository } from "../iam/access.repository.js";
import { AccessService } from "../iam/access.service.js";
import { RequirePermission } from "../iam/decorators/require-permission.decorator.js";
import { AuthGuard } from "../iam/guards/auth.guard.js";
import { RbacGuard } from "../iam/guards/rbac.guard.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import { type AiCommandDto, aiCommandSchema } from "./dto/ai-command.dto.js";
import { PlatformAiGuard } from "./platform-ai.guard.js";

@Controller()
class TestBillingController {
  @Post("platform")
  @HttpCode(200)
  @UseGuards(SessionAuthGuard, PlatformAiGuard)
  platform(@Body({ schema: aiCommandSchema }) input: AiCommandDto) {
    return input;
  }

  @Get("me")
  @UseGuards(SessionAuthGuard)
  me(@CurrentSessionContext() session: SessionAuthContext) {
    return { userId: session.userId };
  }

  @Get("quotas")
  @UseGuards(AuthGuard, RbacGuard)
  @RequirePermission("ai_quotas:read")
  quotas(@CurrentSessionContext() session: SessionAuthContext) {
    return { organizationId: session.organizationId };
  }
}

describe("AI 计费身份隔离", () => {
  let app: NestNodeApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [TestBillingController],
      providers: [
        AuthGuard,
        SessionAuthGuard,
        RbacGuard,
        PlatformAiGuard,
        AccessService,
        {
          provide: TokenService,
          useValue: {
            verifyAccessToken: async (userId: string) => ({
              userId,
              sessionId: "session",
              organizationId: userId === "root" ? null : "org",
            }),
          },
        },
        {
          provide: AccessRepository,
          useValue: {
            findActiveSession: async () => ({}),
            findActiveUser: async (id: string) => ({ id, isSuperAdmin: id === "root" }),
            findActiveOrganization: async (id: string) => ({ id }),
            findActiveMembership: async (id: string) => ({ id }),
            listPermissionKeysForMembership: async (id: string) =>
              id === "owner"
                ? permissionKeys.filter((k) => k.startsWith("ai_"))
                : id === "batch"
                  ? ["ai_quotas:batch_update"]
                  : [],
          },
        },
      ],
    }).compile();
    app = module.createNestApplication<NestNodeApplication>(new NodeAdapter());
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter(app.get(HttpAdapterHost)));
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });

  function send(userId?: string, extra: Record<string, unknown> = {}) {
    return app.inject({
      method: "POST",
      url: "/platform",
      headers: userId ? { authorization: `Bearer ${userId}` } : {},
      payload: { requestId: "test", ...extra },
    });
  }

  it("组织全权不能进入平台", async () => {
    const results = await Promise.all([
      send(),
      send("member"),
      send("owner"),
      send("root"),
      send("owner", { isSuperAdmin: true }),
    ]);
    expect(results.map((r) => r.statusCode)).toEqual([401, 403, 403, 200, 403]);
  });
  it.each([
    { isSuperAdmin: true },
    { userId: "another" },
    { amount: 100 },
  ])("拒绝伪造字段 %j", async (payload) => {
    const response = await send("root", payload);
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload)).toMatchObject({
      code: "VALIDATION_FAILED",
      message: "参数校验失败",
    });
  });
  it("本人仅取登录身份，组织接口仅接受有对应读取权的组织会话", async () => {
    const read = (url: string, userId: string) =>
      app.inject({ method: "GET", url, headers: { authorization: `Bearer ${userId}` } });
    expect(JSON.parse((await read("/me?userId=root", "member")).payload)).toEqual({
      userId: "member",
    });
    const results = await Promise.all(
      ["owner", "member", "batch", "root"].map((id) => read("/quotas", id)),
    );
    expect(results.map((r) => r.statusCode)).toEqual([200, 403, 403, 403]);
  });
});
