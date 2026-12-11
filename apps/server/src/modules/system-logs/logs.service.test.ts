import { expect, it } from "vitest";
import { LogsService } from "./logs.service.js";

it("链路超限时明确标记，空链路返回 404", async () => {
  const items = Array.from({ length: 201 }, (_, id) => ({ id }));
  const service = new LogsService({ trace: async () => items } as never);
  const trace = await service.trace("t");
  expect(trace.truncated).toBe(true);
  expect(trace.items).toHaveLength(200);
  items.length = 0;
  await expect(service.trace("t")).rejects.toMatchObject({ status: 404 });
});
