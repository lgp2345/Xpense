import { afterEach, expect, it, vi } from "vitest";
import { login, TEST_PHONES, testIds } from "../../test/auth-test-helpers.js";
import { createTestApp, type TestAppHarness } from "../../test/create-test-app.js";
import { PersonalStatisticsRepository } from "./personal-statistics.repository.js";

let harness: TestAppHarness;
afterEach(async () => {
  await harness?.app.close();
});
it("authenticates private endpoints, validates strict input and separates ordinary/admin users", async () => {
  harness = await createTestApp();
  expect(
    (await harness.app.inject({ method: "GET", url: "/api/personal-entries/list" })).statusCode,
  ).toBe(401);
  const tokens = await login(harness.app, TEST_PHONES.viewer);
  const headers = { authorization: `Bearer ${tokens.accessToken}` };
  const payload = {
    kind: "expense",
    categoryKey: "shopping",
    amountMinor: 50000,
    occurredOn: "2026-10-01",
  };
  expect(
    (
      await harness.app.inject({
        method: "POST",
        url: "/api/personal-entries/create",
        headers,
        payload: { ...payload, userId: "fake" },
      })
    ).statusCode,
  ).toBe(400);
  const created = await harness.app.inject({
    method: "POST",
    url: "/api/personal-entries/create",
    headers,
    payload,
  });
  expect(created.statusCode).toBe(200);
  const entry = created.json().data;
  const refund = await harness.app.inject({
    method: "POST",
    url: "/api/personal-entries/create",
    headers,
    payload: {
      kind: "refund",
      originalEntryId: entry.id,
      amountMinor: 20000,
      occurredOn: "2026-11-01",
    },
  });
  expect(refund.statusCode).toBe(200);
  const admin = await login(harness.app, TEST_PHONES.super);
  expect(
    (
      await harness.app.inject({
        method: "POST",
        url: "/api/personal-entries/delete",
        headers: { authorization: `Bearer ${admin.accessToken}` },
        payload: { id: entry.id },
      })
    ).statusCode,
  ).toBe(404);
  const list = await harness.app.inject({
    method: "GET",
    url: "/api/personal-entries/list",
    headers,
  });
  expect(list.json().data.items).toHaveLength(2);
  expect(
    (
      await harness.app.inject({
        method: "POST",
        url: "/api/personal-entries/delete",
        headers,
        payload: { id: entry.id },
      })
    ).statusCode,
  ).toBe(400);
  expect(
    (
      await harness.app.inject({
        method: "POST",
        url: "/api/personal-entries/update",
        headers,
        payload: { ...payload, id: entry.id, note: "更正" },
      })
    ).statusCode,
  ).toBe(200);
});
it("covers monthly authentication, parameter rejection and database failure redaction", async () => {
  harness = await createTestApp();
  for (const [method, url] of [
    ["GET", "/api/personal-statistics/monthly?month=2026-11"],
    ["POST", "/api/personal-entries/create"],
    ["POST", "/api/personal-entries/update"],
    ["POST", "/api/personal-entries/delete"],
  ] as const) {
    expect((await harness.app.inject({ method, url })).statusCode).toBe(401);
  }
  const { accessToken } = await login(harness.app, TEST_PHONES.owner);
  const headers = { authorization: `Bearer ${accessToken}` };
  expect(
    (
      await harness.app.inject({
        method: "GET",
        url: "/api/personal-statistics/monthly?month=bad",
        headers,
      })
    ).statusCode,
  ).toBe(400);
  const repository = harness.app.get(PersonalStatisticsRepository);
  const monthly = vi.spyOn(repository, "monthly").mockResolvedValue({
    month: "2026-11",
    currencyCode: "CNY",
    incomeMinor: 0,
    expenseMinor: 0,
    refundMinor: 0,
    netExpenseMinor: 0,
    netMinor: 0,
    expenseByCategory: [],
  });
  const result = await harness.app.inject({
    method: "GET",
    url: "/api/personal-statistics/monthly?month=2026-11",
    headers,
  });
  expect(result.statusCode).toBe(200);
  expect(monthly).toHaveBeenCalledWith(testIds.ownerUser, "2026-11");
  monthly.mockRejectedValue(new Error("SQL parameters: private-note-123"));
  const failure = await harness.app.inject({
    method: "GET",
    url: "/api/personal-statistics/monthly?month=2026-11",
    headers,
  });
  expect(failure.statusCode).toBe(500);
  expect(failure.payload).not.toContain("private-note-123");
});
