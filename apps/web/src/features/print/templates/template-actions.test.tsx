import { expect, it, vi } from "vitest";
import { readDefault } from "./template-actions";

it("设置默认前按目标场景查找跨页默认，未返回快照禁止提交", async () => {
  const currentDefault = { id: "old", version: 2 };
  const list = vi
    .fn()
    .mockResolvedValueOnce({ items: [], currentDefault })
    .mockResolvedValueOnce({ items: [] });
  expect(await readDefault({ list }, "rental.bill.deposit")).toEqual(currentDefault);
  expect(list).toHaveBeenCalledWith({ sceneCode: "rental.bill.deposit", page: 1, pageSize: 1 });
  await expect(readDefault({ list }, "rental.bill.collection")).rejects.toThrow();
});
