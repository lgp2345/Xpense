import { Test } from "@nestjs/testing";
import { expect, it, vi } from "vitest";
import { printBill } from "../../../test/print-bill-fixtures.js";
import { BillsReadService } from "../../rental/bills-read.service.js";
import { BillSourceService } from "./bill-source.service.js";

it("按账单类型检查场景、拒绝作废并原样传播资金读取错误", async () => {
  const bill = printBill();
  const detail = vi.fn().mockResolvedValue(bill);
  const module = await Test.createTestingModule({
    providers: [BillSourceService, { provide: BillsReadService, useValue: { detail } }],
  }).compile();
  const service = module.get(BillSourceService);
  const auth = {
    userId: "u",
    sessionId: "s",
    organizationId: "o",
    permissions: [],
    isSuperAdmin: false,
  };
  const read = () =>
    service.read(auth, { businessId: bill.id, sceneCode: "rental.bill.collection" });
  expect(await read()).toBe(bill);
  expect(detail).toHaveBeenCalledWith(auth, { id: bill.id });
  await expect(
    service.read(auth, { businessId: bill.id, sceneCode: "rental.bill.deposit" }),
  ).rejects.toMatchObject({ status: 400 });
  bill.status = "voided";
  await expect(read()).rejects.toMatchObject({ status: 409 });
  detail.mockRejectedValueOnce(new Error("资金不可用"));
  await expect(read()).rejects.toThrow("资金不可用");
  await module.close();
});
