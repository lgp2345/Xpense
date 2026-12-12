import { expect, it, vi } from "vitest";
import { describeRead, replayQueries } from "./chat-replay.js";

it("重放最近七天使用原解析日期，执行前重新鉴权，不让模型改写筛选", async () => {
  const query = describeRead(
    "list_personal_entries",
    { recentDays: 7, kind: "expense" },
    { dateFrom: "2026-11-24", dateTo: "2026-11-30" },
  );
  expect(query?.input).toEqual({ dateFrom: "2026-11-24", dateTo: "2026-11-30", kind: "expense" });
  if (!query) throw Error();
  const options = {
    authorizeModelCall: vi.fn().mockResolvedValue([{ name: query.name }]),
    executeTool: vi.fn().mockResolvedValue({ total: 2 }),
    systemGuidance: "",
  };
  await replayQueries([query], options, new AbortController().signal);
  expect(options.executeTool).toHaveBeenCalledWith(
    query.name,
    query.input,
    expect.any(String),
    expect.any(AbortSignal),
  );
  options.authorizeModelCall.mockResolvedValue([]);
  await expect(replayQueries([query], options, new AbortController().signal)).rejects.toThrow();
  expect(options.executeTool).toHaveBeenCalledOnce();
});
it("预览、写入及敏感联系方式不可重放", () => {
  for (const name of [
    "preview_period_bill",
    "preview_deposits",
    "get_contract_contacts",
    "create_entry",
  ])
    expect(describeRead(name, {}, {})).toBeNull();
});
