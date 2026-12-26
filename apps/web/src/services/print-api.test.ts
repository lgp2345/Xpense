import { expect, it, vi } from "vitest";
import { createPrintApi } from "./print-api";

it("隔离平台管理和业务预览，仅传四个参数并支持取消", async () => {
  const client = { get: vi.fn(), post: vi.fn(), postPdf: vi.fn() };
  const api = createPrintApi(client);
  const signal = new AbortController().signal;
  const q = {
    page: 1,
    pageSize: 20,
    sceneCode: "rental.bill.collection" as const,
    businessId: "bill",
    template: "private",
    organizationId: "org",
  };
  await api.manage("platform").list(q);
  await api.manage("organization").detail("id");
  await api.available(q, signal);
  await api.preview({ ...q, expectedVersion: 3, templateId: "selected" }, signal);
  expect(client.get.mock.calls.map(([url]) => url.split("?")[0])).toEqual([
    "/platform/print/templates/list",
    "/print/templates/detail",
    "/print/templates/available",
  ]);
  expect(client.get.mock.calls[2]?.[1].signal).toBe(signal);
  expect(JSON.stringify(client.get.mock.calls)).not.toContain("private");
  expect(client.postPdf).toHaveBeenCalledWith(
    "/print/preview",
    { sceneCode: q.sceneCode, businessId: "bill", templateId: "selected", expectedVersion: 3 },
    expect.objectContaining({ signal }),
  );
});
