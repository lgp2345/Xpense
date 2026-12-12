import { expect, it } from "vitest";
import { buildDraft, draftExpired } from "./chat-task.service.js";

it("只有待补充草稿七天到期，查看不续期", () => {
  const lastEditedAt = new Date("2026-12-01T00:00:00Z");
  const now = new Date("2026-12-08T00:00:00Z");
  expect(draftExpired({ lastEditedAt, status: "draft" }, now)).toBe(true);
  expect(draftExpired({ lastEditedAt, status: "pending" }, now)).toBe(false);
});
it("应收随租金联动，实收保留人工输入，合同草稿不提交", () => {
  const draft = buildDraft("contract.create", { rentAmountMinor: 450000, receivedMinor: 450000 });
  const revised = buildDraft("contract.create", { rentAmountMinor: 480000 }, draft);
  expect(revised.values).toMatchObject({
    rentAmountMinor: 480000,
    dueMinor: 480000,
    receivedMinor: 450000,
  });
  expect(revised.origins).toMatchObject({
    dueMinor: "computed",
    rentAmountMinor: "edited",
    receivedMinor: "user",
  });
  expect(revised.status).toBe("draft");
});
it("金额和日期必须符合个人账本规则", () => {
  expect(
    buildDraft("entry.create", {
      kind: "expense",
      amountMinor: 1250,
      categoryKey: "food",
      occurredOn: "2026-12-01",
    }).status,
  ).toBe("pending");
  expect(() => buildDraft("entry.create", { amountMinor: -1 })).toThrow();
  expect(() => buildDraft("entry.create", { occurredOn: "2026-02-29" })).toThrow();
});
