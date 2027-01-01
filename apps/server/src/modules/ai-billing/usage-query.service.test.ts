import { expect, it } from "vitest";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { UsageQueryService } from "./usage-query.service.js";

const auth: SessionAuthContext = {
  accessScope: "organization",
  organizationId: "org",
  userId: "member",
  sessionId: "s",
  isSuperAdmin: false,
  permissions: [],
};
const pool = { orgLimit: "1000", orgUsed: "300", orgRemaining: "700" };
const service = new UsageQueryService(
  { run: (work: () => Promise<unknown>) => work() } as never,
  { period: async () => ({ resetAt: new Date() }), personalTrend: async () => [] } as never,
  {} as never,
  {
    resolve: async () => ({
      organizationId: "org",
      periodId: "current",
      status: "active",
      remainingDays: 3,
    }),
  } as never,
  {
    get: async () => ({ ...pool, effective: "100", used: "20", personalRemaining: "80" }),
  } as never,
  {} as never,
);

it.each([
  "personal",
  "organization",
] as const)("在 %s 会话查询当前和历史账期时按概览权限返回组织用量", async (scope) => {
  for (const periodId of [undefined, "past"]) {
    const query = { scope, periodId };
    for (const permissions of [
      [],
      ["ai_usage:details", "ai_quotas:read"],
    ] as SessionAuthContext["permissions"][]) {
      expect(await service.mine({ ...auth, permissions }, query)).toMatchObject({
        orgLimit: null,
        orgUsed: null,
        orgRemaining: null,
        used: "20",
        limit: "100",
        remaining: "80",
        daysRemaining: 3,
      });
    }
    expect(await service.mine({ ...auth, permissions: ["ai_usage:read"] }, query)).toMatchObject(
      pool,
    );
    expect(await service.mine({ ...auth, isSuperAdmin: true }, query)).toMatchObject(pool);
  }
});
