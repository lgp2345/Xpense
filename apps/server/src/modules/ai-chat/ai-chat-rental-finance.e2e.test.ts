import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { mockChatGenerationStorage } from "../../test/chat-generation-fixture.js";

import { createRentalFinanceHttpHarness } from "../../test/rental-finance-http-harness.js";
import { rentalTestIds } from "../../test/rental-test-state.js";
import { ChatGenerationRepository } from "./chat-generation.repository.js";
import { CHAT_MODEL, type ChatModel } from "./chat-model.js";

it("通过聊天 HTTP 查询时隔离跨组织合同、支持补读数并保持财务只读", async () => {
  const h = await createRentalFinanceHttpHarness();
  try {
    const repository = h.app.get(ChatGenerationRepository);
    const model = h.app.get<ChatModel>(CHAT_MODEL);
    vi.spyOn(model, "ready").mockImplementation(() => {});
    const rows = mockChatGenerationStorage(repository);
    let result: unknown;
    let failure: unknown;
    vi.spyOn(model, "streamWithTools").mockImplementation(
      async function* (messages, options, signal) {
        const question = messages.at(-1)?.content ?? "";
        const available = new Set(
          (await options.authorizeModelCall(0, signal)).map(({ name }) => name),
        );
        const execute = (name: string, input: object, callId: string) => {
          expect(available.has(name)).toBe(true);
          return options.executeTool(name, input, callId, signal).catch((error) => {
            failure = error;
            throw error;
          });
        };

        let response: unknown;
        if (question.includes("跨组织")) {
          response = await execute(
            "get_period_bill_context",
            { contractId: rentalTestIds.foreignContract },
            "foreign-contract",
          );
        } else if (question.includes("补充水表")) {
          expect(messages.at(-2)?.content).toBe("请补充水表和电表读数");
          response = await execute(
            "preview_period_bill",
            {
              contractId: h.financeContractId,
              period: "next",
              readings: [
                { kind: "water", reading: "260" },
                { kind: "electricity", reading: "80" },
              ],
            },
            "complete-period-preview",
          );
        } else if (question.includes("周期预览")) {
          const context = await execute(
            "get_period_bill_context",
            { contractId: h.financeContractId },
            "period-context",
          );
          const preview = await execute(
            "preview_period_bill",
            { contractId: h.financeContractId, period: "next" },
            "missing-period-preview",
          );
          response = { context, preview };
        } else if (question.includes("押金")) {
          response = await execute(
            "preview_deposits",
            { contractId: h.financeContractId, depositDueDates: {} },
            "deposit-preview",
          );
        } else {
          response = await execute(
            "list_bills",
            { contractId: h.financeContractId, page: 1, pageSize: 10 },
            "bill-list",
          );
        }
        result = response;
        yield question.includes("周期预览") ? "请补充水表和电表读数" : "查询完成";
      },
    );

    const beforeWrites = {
      bills: structuredClone(h.state.rental.bills),
      billGenerations: structuredClone(h.state.rental.billGenerations),
      meterReadings: structuredClone(h.state.rental.meterReadings),
      meterReadingRevisions: structuredClone(h.state.rental.meterReadingRevisions),
      financeRequests: structuredClone(h.state.rental.financeRequests),
      billCounter: h.state.rental.billCounter,
    };
    const conversationId = randomUUID();
    async function ask(text: string) {
      result = undefined;
      const response = await h.request("/ai-chat/messages/send", {
        conversationId,
        clientRequestId: randomUUID(),
        space: "organization",
        text,
      });
      expect(response.statusCode, response.payload).toBe(200);
      const events = response.payload
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { type: string; text?: string; status?: string });
      if (failure) throw failure;
      expect(events[0]?.type).toBe("start");
      expect(events.at(-1)).toMatchObject({ type: "end", status: "completed" });
      expect(response.payload).not.toContain("missingDepositSourceKeys");
      return result;
    }

    expect(await ask("查询跨组织合同")).toMatchObject({ status: "not_found" });
    const incomplete = await ask("查看下一期周期预览，缺读数先列出来");
    expect(incomplete).toMatchObject({
      preview: {
        amountStatus: "incomplete",
        missingFields: expect.arrayContaining(["waterReading", "electricityReading"]),
      },
    });
    expect(incomplete).not.toHaveProperty("preview.amountMinor");
    expect(await ask("补充水表260和电表80，再预览下一期")).toMatchObject({
      amountStatus: "complete",
      currencyCode: "CNY",
      amountMinor: expect.any(Number),
    });
    expect(rows.at(-1)?.requiredPermissions).toEqual(
      expect.arrayContaining([
        "rental_contracts:read",
        "rental_bills:read",
        "rental_period_bills:generate",
      ]),
    );
    expect(await ask("预览押金并说明缺少的到期日")).toMatchObject({
      missingDepositSourceKeys: expect.arrayContaining([expect.any(String)]),
    });
    expect(await ask("查看当前账单")).toMatchObject({ items: [] });
    expect(h.state.rental.bills).toEqual(beforeWrites.bills);
    expect(h.state.rental.billGenerations).toEqual(beforeWrites.billGenerations);
    expect(h.state.rental.meterReadings).toEqual(beforeWrites.meterReadings);
    expect(h.state.rental.meterReadingRevisions).toEqual(beforeWrites.meterReadingRevisions);
    expect(h.state.rental.financeRequests).toEqual(beforeWrites.financeRequests);
    expect(h.state.rental.billCounter).toBe(beforeWrites.billCounter);
  } finally {
    vi.restoreAllMocks();
    await h.app.close();
  }
});
