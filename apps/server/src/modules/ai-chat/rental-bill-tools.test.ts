import { ForbiddenException } from "@nestjs/common";
import { MODULE_METADATA } from "@nestjs/common/constants.js";
import type { PermissionKey } from "@xpense/shared";
import { describe, expect, it, vi } from "vitest";
import { REQUIRE_PERMISSION_KEY } from "../iam/decorators/require-permission.decorator.js";
import { BillsController } from "../rental/bills.controller.js";
import { BillsService } from "../rental/bills.service.js";
import { BillsReadService } from "../rental/bills-read.service.js";
import { PeriodBillsController } from "../rental/period-bills.controller.js";
import { PeriodBillsService } from "../rental/period-bills.service.js";
import { RentalModule } from "../rental/rental.module.js";
import { createRentalBillTools } from "./rental-bill-tools.js";
import { createRentalToolRegistry } from "./rental-tool-access.js";

const contractId = "00000000-0000-4000-8000-000000000001";
const billId = "00000000-0000-4000-8000-000000000002";
const depositPermissions = [
  "rental_contracts:read",
  "rental_bills:read",
  "rental_bills:generate",
] as const;
const periodPermissions = [
  "rental_contracts:read",
  "rental_bills:read",
  "rental_period_bills:generate",
] as const;
const allPreviewPermissions: PermissionKey[] = [
  ...new Set([...depositPermissions, ...periodPermissions]),
];

function context(permissions: readonly PermissionKey[]) {
  return {
    authContext: {
      accessScope: "organization" as const,
      organizationId: "org",
      userId: "user",
      sessionId: "session",
      isSuperAdmin: false,
      permissions: [...permissions],
    },
    chatSpace: "organization" as const,
    userMessage: "查询账单",
  };
}

function harness() {
  const page = {
    items: [
      {
        id: billId,
        billNumber: "RB-2026-000001",
        contractId,
        contractNumber: "RC-2026-000001",
        propertyId: "property",
        propertyName: "房产",
        currencyCode: "USD",
        type: "period",
        status: "active",
        sourceKey: "period:2026-01-01:2026-01-31",
        periodStart: "2026-01-01",
        periodEnd: "2026-01-31",
        effectiveEnd: "2026-01-31",
        dueDate: "2026-01-01",
        amountMinor: 1500,
        dueState: "upcoming",
        createdAt: "2026-01-01T00:00:00.000Z",
        financial: { outstandingMinor: 1200 },
      },
    ],
    total: 26,
    page: 2,
    pageSize: 5,
    totals: {
      byCurrency: [
        {
          currencyCode: "USD",
          rentAmountMinor: 15000,
          depositAmountMinor: 0,
          financial: { outstandingMinor: 12000 },
        },
        {
          currencyCode: "CNY",
          rentAmountMinor: 8000,
          depositAmountMinor: 0,
          financial: { outstandingMinor: 6000 },
        },
      ],
    },
    coverage: null,
  };
  const depositPreview = {
    items: [
      {
        currencyCode: "CNY",
        type: "deposit",
        sourceKey: "deposit:rent",
        periodStart: null,
        periodEnd: null,
        effectiveEnd: null,
        dueDate: null,
        amountMinor: 300000,
        lines: [{ kind: "deposit", label: "租赁押金", amountMinor: 300000 }],
        disposition: "create",
        existingBillId: null,
      },
    ],
    total: 1,
    page: 2,
    pageSize: 1,
    version: "deposit-version",
    canGenerate: false,
    createCount: 1,
    existingCount: 0,
    totals: {
      byCurrency: [{ currencyCode: "CNY", depositAmountMinor: 300000 }],
    },
    createTotals: { depositAmountMinor: 300000 },
    missingDepositSourceKeys: ["deposit:rent"],
    depositInputs: [{ sourceKey: "deposit:rent", label: "租赁押金", amountMinor: 300000 }],
    terminationReference: null,
  };
  const periodContext = {
    version: "context-version",
    billingStart: null,
    canSelectBillingStart: false,
    nextPeriod: { periodStart: "2026-01-01", periodEnd: "2026-01-31" },
    defaultDueDate: "2026-01-01",
    defaults: { waterCollectionEnabled: true, electricityCollectionEnabled: false },
    baselineReadings: [{ kind: "water", reading: "100" }],
    defaultReadings: [{ kind: "water", reading: "100" }],
    selectablePeriods: [],
    missingFields: [],
  };
  const periodPreview = {
    version: "period-version",
    period: { periodStart: "2026-01-01", periodEnd: "2026-01-31" },
    dueDate: "2026-01-01",
    baselineReadings: [{ kind: "water", reading: "100" }],
    defaultReadings: [{ kind: "water", reading: "100" }],
    defaults: { waterCollectionEnabled: true, electricityCollectionEnabled: false },
    lines: [{ kind: "rent_period", label: "租金", amountMinor: 5000 }],
    amountMinor: 5000,
    missingFields: [],
    canConfirm: true,
    currencyCode: "CNY",
  };
  const read = {
    list: vi.fn(async () => page),
    detail: vi.fn(async () => ({ ...page.items[0], lines: [], history: [] })),
  };
  const deposits = { preview: vi.fn(async () => depositPreview) };
  const periods = {
    context: vi.fn(async () => periodContext),
    preview: vi.fn(async () => periodPreview),
    previewForChat: vi.fn(async () => periodPreview),
  };
  const tools = createRentalToolRegistry(
    createRentalBillTools({
      reads: read as never,
      deposits: deposits as never,
      periods: periods as never,
    }),
  );
  return { tools, read, deposits, periods, page, depositPreview, periodContext, periodPreview };
}

describe("租赁账单聊天工具", () => {
  it("账单已知标识查询只要求 read，并保留服务端分页与各币种完整汇总", async () => {
    const h = harness();
    const auth = context(["rental_bills:read"]);

    expect(h.tools.listAvailable(auth).map(({ name }) => name)).toEqual(["list_bills", "get_bill"]);
    const result = await h.tools.execute(auth, "list_bills", {
      contractId,
      status: "active",
      page: 2,
      pageSize: 5,
    });

    expect(h.read.list).toHaveBeenCalledWith(expect.objectContaining({ organizationId: "org" }), {
      contractId,
      status: "active",
      page: 2,
      pageSize: 5,
    });
    expect(result.content).toMatchObject({
      items: [{ id: billId, currencyCode: "USD", amountMinor: 1500 }],
      total: 26,
      page: 2,
      pageSize: 5,
      totals: { byCurrency: [{ currencyCode: "USD" }, { currencyCode: "CNY" }] },
    });

    await h.tools.execute(auth, "get_bill", { id: billId });
    expect(h.read.detail).toHaveBeenCalledWith(expect.objectContaining({ organizationId: "org" }), {
      id: billId,
    });
  });

  it("三项前置权限缺一时拒绝对应预览且不调用账单服务", async () => {
    const h = harness();
    for (const missing of depositPermissions) {
      const auth = context(depositPermissions.filter((permission) => permission !== missing));
      expect(h.tools.listAvailable(auth).map(({ name }) => name)).not.toContain("preview_deposits");
      await expect(
        h.tools.execute(auth, "preview_deposits", { contractId }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
    for (const missing of periodPermissions) {
      const auth = context(periodPermissions.filter((permission) => permission !== missing));
      expect(h.tools.listAvailable(auth).map(({ name }) => name)).not.toContain(
        "get_period_bill_context",
      );
      expect(h.tools.listAvailable(auth).map(({ name }) => name)).not.toContain(
        "preview_period_bill",
      );
      await expect(
        h.tools.execute(auth, "get_period_bill_context", { contractId }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        h.tools.execute(auth, "preview_period_bill", { contractId, period: "next" }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(h.deposits.preview).not.toHaveBeenCalled();
    expect(h.periods.context).not.toHaveBeenCalled();
    expect(h.periods.previewForChat).not.toHaveBeenCalled();
  });

  it("押金预览强制 deposits 范围并保留到期日缺项、版本和完整分币种汇总", async () => {
    const h = harness();
    const auth = context(allPreviewPermissions);
    const result = await h.tools.execute(auth, "preview_deposits", {
      contractId,
      depositDueDates: {},
      page: 2,
      pageSize: 1,
      expectedVersion: "deposit-version",
    });

    expect(h.deposits.preview).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: "org" }),
      {
        contractId,
        depositDueDates: {},
        scope: "deposits",
        page: 2,
        pageSize: 1,
        expectedVersion: "deposit-version",
      },
    );
    expect(result.content).toMatchObject({
      items: [{ disposition: "create", dueDate: null, currencyCode: "CNY" }],
      page: 2,
      version: "deposit-version",
      missingDepositSourceKeys: ["deposit:rent"],
      totals: { byCurrency: [{ currencyCode: "CNY", depositAmountMinor: 300000 }] },
    });
    await expect(
      h.tools.execute(auth, "preview_deposits", { contractId, amountMinor: 100 }),
    ).rejects.toMatchObject({ status: 400 });
    expect(h.deposits.preview).toHaveBeenCalledTimes(1);
  });

  it("周期预览只接受 next 或日历月份，并在缺项时隐藏部分合计", async () => {
    const h = harness();
    const auth = context(allPreviewPermissions);
    await h.tools.execute(auth, "get_period_bill_context", { contractId });
    const result = await h.tools.execute(auth, "preview_period_bill", {
      contractId,
      period: "next",
      readings: [{ kind: "water", reading: "120" }],
      dueDate: "2026-01-02",
    });

    expect(h.periods.previewForChat).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: "org" }),
      {
        contractId,
        periodStart: "2026-01-01",
        readings: [{ kind: "water", reading: "120" }],
        dueDate: "2026-01-02",
        extraFees: [],
      },
    );
    expect(result.content).toMatchObject({
      period: { periodStart: "2026-01-01", periodEnd: "2026-01-31" },
      currencyCode: "CNY",
      amountStatus: "complete",
      missingFields: [],
      amountMinor: 5000,
    });

    h.periods.previewForChat.mockResolvedValueOnce({
      ...h.periodPreview,
      missingFields: ["waterReading"],
      canConfirm: false,
      amountMinor: 5000,
    } as never);
    const incomplete = await h.tools.execute(auth, "preview_period_bill", {
      contractId,
      period: "next",
    });
    expect(incomplete.content).toMatchObject({
      currencyCode: "CNY",
      amountStatus: "incomplete",
      missingFields: ["waterReading"],
      canConfirm: false,
    });
    expect(incomplete.content).not.toHaveProperty("amountMinor");
  });

  it("显式月份从候选账期中解析，未知方法和模型金额字段在业务调用前拒绝", async () => {
    const h = harness();
    const auth = context(allPreviewPermissions);
    h.periods.context.mockResolvedValue({
      ...h.periodContext,
      canSelectBillingStart: true,
      selectablePeriods: [
        { periodStart: "2026-01-01", periodEnd: "2026-01-31" },
        { periodStart: "2026-02-01", periodEnd: "2026-02-14" },
        { periodStart: "2026-02-15", periodEnd: "2026-02-28" },
      ],
    } as never);
    const ambiguous = await h.tools.execute(auth, "preview_period_bill", {
      contractId,
      period: "2026-02",
    });
    expect(ambiguous.content).toMatchObject({
      status: "needs_clarification",
      candidates: [
        { periodStart: "2026-02-01", periodEnd: "2026-02-14" },
        { periodStart: "2026-02-15", periodEnd: "2026-02-28" },
      ],
    });
    expect(h.periods.previewForChat).not.toHaveBeenCalled();

    const result = await h.tools.execute(auth, "preview_period_bill", {
      contractId,
      period: "2026-02-15",
      baselineReadings: [{ kind: "water", reading: "100" }],
    });

    expect(h.periods.previewForChat).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        periodStart: "2026-02-15",
        billingStart: {
          firstPeriodStart: "2026-02-15",
          baselineReadings: [{ kind: "water", reading: "100" }],
        },
      }),
    );
    expect(result.content).toMatchObject({ currencyCode: "CNY" });

    const before = h.periods.previewForChat.mock.calls.length;
    await expect(
      h.tools.execute(auth, "preview_period_bill", {
        contractId,
        period: "next",
        amountMinor: 100,
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      h.tools.execute(auth, "preview_period_bill", {
        contractId,
        period: "next",
        operation: "generate",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(h.periods.previewForChat).toHaveBeenCalledTimes(before);
  });

  it("工具所需权限与两类账单控制器的权限声明一致", () => {
    expect(Reflect.getMetadata(REQUIRE_PERMISSION_KEY, BillsController.prototype.list)).toBe(
      "rental_bills:read",
    );
    expect(Reflect.getMetadata(REQUIRE_PERMISSION_KEY, BillsController.prototype.detail)).toBe(
      "rental_bills:read",
    );
    expect(Reflect.getMetadata(REQUIRE_PERMISSION_KEY, BillsController.prototype.preview)).toEqual([
      "rental_contracts:read",
      "rental_bills:read",
      "rental_bills:generate",
    ]);
    expect(
      Reflect.getMetadata(REQUIRE_PERMISSION_KEY, PeriodBillsController.prototype.context),
    ).toEqual(["rental_contracts:read", "rental_bills:read", "rental_period_bills:generate"]);
    expect(
      Reflect.getMetadata(REQUIRE_PERMISSION_KEY, PeriodBillsController.prototype.preview),
    ).toEqual(["rental_contracts:read", "rental_bills:read", "rental_period_bills:generate"]);
  });

  it("工具输入均可输出 JSON Schema，租赁模块只向聊天层导出所需服务", () => {
    const h = harness();
    for (const tool of h.tools.listAvailable(context(allPreviewPermissions))) {
      expect(tool.inputSchema.toJSONSchema({ io: "input" })).toMatchObject({
        type: "object",
        additionalProperties: false,
      });
    }
    expect(h.tools.listAvailable(context(allPreviewPermissions)).map(({ name }) => name)).toEqual([
      "list_bills",
      "get_bill",
      "preview_deposits",
      "get_period_bill_context",
      "preview_period_bill",
    ]);
    const exports = Reflect.getMetadata(MODULE_METADATA.EXPORTS, RentalModule);
    expect(exports).toEqual(
      expect.arrayContaining([BillsReadService, BillsService, PeriodBillsService]),
    );
  });
});
