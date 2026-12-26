import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ApiError } from "@/services/api-error";
import { usePrintPreview } from "./use-print-preview";

const a = {
  id: "a",
  name: "模板 A",
  source: "system" as const,
  width: 241,
  height: 140,
  version: 1,
};
const b = { ...a, id: "b" };
const page = { page: 1, pageSize: 20, total: 2, items: [b], preferredTemplate: a };
const target = {
  businessId: "bill",
  billNumber: "abc",
  sceneCode: "rental.bill.collection" as const,
};
afterEach(() => vi.unstubAllGlobals());
it("A→B→A 只展示最后一次，切换会话撤销旧文件", async () => {
  const pending = Array.from({ length: 3 }, () => Promise.withResolvers<Blob>());
  const queue = [...pending];
  const api = {
    available: vi.fn().mockResolvedValue(page),
    preview: vi.fn(() => queue.shift()?.promise ?? Promise.resolve(new Blob())),
  };
  const revokeObjectURL = vi.fn();
  const createObjectURL = vi.fn(() => "blob:final");
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
  const { result, rerender } = renderHook(
    ({ contextKey }) => usePrintPreview({ api, target, contextKey, authorized: true }),
    { initialProps: { contextKey: "a" } },
  );
  await waitFor(() => expect(result.current.choices).toHaveLength(2));
  act(() => result.current.choose("b"));
  act(() => result.current.choose("a"));
  await act(async () => {
    pending[2]?.resolve(new Blob());
  });
  await act(async () => {
    pending[1]?.resolve(new Blob());
    pending[0]?.resolve(new Blob());
  });
  expect(createObjectURL).toHaveBeenCalledTimes(1);
  expect(result.current.url).toBe("blob:final");
  rerender({ contextKey: "b" });
  expect(result.current.url).toBeNull();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:final");
});
it("冲突刷新后等待重新选择，不自动换模板", async () => {
  const api = {
    available: vi.fn().mockResolvedValue(page),
    preview: vi.fn().mockRejectedValue(new ApiError(409, "CONFLICT", "冲突")),
  };
  const { result } = renderHook(() =>
    usePrintPreview({ api, target, contextKey: "a", authorized: true }),
  );
  await waitFor(() => expect(api.available).toHaveBeenCalledTimes(2));
  expect(result.current.selected).toBeUndefined();
  expect(api.preview).toHaveBeenCalledTimes(1);
});
