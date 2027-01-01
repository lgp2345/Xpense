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
function createService(effective: string | null, totals = pool) {
  return new UsageQueryService(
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
      get: async () => ({
        ...totals,
        effective,
        used: "20",
        personalRemaining: effective === null ? null : "80",
      }),
    } as never,
    {} as never,
  );
}
const service = createService("100");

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
        sharedUsagePercent: null,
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

it.each([
  ["0", "1000", "0"],
  ["644", "1000", "64"],
  ["645", "1000", "65"],
  ["1200", "1000", "120"],
  ["10", "0", null],
])("共享额度 %s / %s 只返回四舍五入的整数百分比", async (orgUsed, orgLimit, expected) => {
  const shared = createService(null, { ...pool, orgUsed, orgLimit });
  for (const periodId of [undefined, "past"]) {
    const query = { scope: "organization" as const, periodId };
    expect(await shared.mine(auth, query)).toMatchObject({
      sharedUsagePercent: expected,
      orgLimit: null,
      orgUsed: null,
      orgRemaining: null,
      used: "20",
    });
    expect(await shared.mine({ ...auth, permissions: ["ai_usage:read"] }, query)).toMatchObject({
      sharedUsagePercent: null,
      orgUsed,
      orgLimit,
    });
  }
});
