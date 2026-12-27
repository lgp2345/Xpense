import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ApiError } from "@/services/api-error";
import { useDesignSession } from "./use-design-session";

it("仅新增不读取列表，保存冲突或取消切换不丢失草稿", async () => {
  const api = {
    detail: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    scenes: vi.fn(),
    fields: vi.fn(),
    create: vi.fn().mockRejectedValue(new ApiError(409, "CONFLICT", "冲突")),
  };
  const { result } = renderHook(() =>
    useDesignSession({
      api,
      rights: { create: true, read: false, update: false, delete: false },
      initial: { mode: "new" },
    }),
  );
  await waitFor(() => expect(result.current.ready).toBe(true));
  act(() => result.current.change({ ...result.current.draft, name: "当前设计" }));
  act(() => {
    void result.current.navigate({ mode: "new" });
  });
  expect(result.current.pending).toBeTruthy();
  act(() => result.current.cancel());
  expect(result.current.draft.name).toBe("当前设计");
  expect(api.create).not.toHaveBeenCalled();
  await act(async () => {
    await expect(result.current.save()).rejects.toThrow("冲突");
  });
  expect(result.current.status).toBe("conflict");
  expect(result.current.dirty).toBe(true);
  expect(api.detail).not.toHaveBeenCalled();
});

it("旧详情迟到不覆盖当前模板，丢弃修改后加载失败仍能继续编辑并保护离开", async () => {
  const { standardTemplates } = await import("@xpense/shared");
  const [a, b] = standardTemplates();
  if (!a || !b) throw Error("缺少样单");
  const slow = Promise.withResolvers<unknown>();
  const api = {
    detail: vi
      .fn()
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({
        ...b.draft,
        id: b.id,
        version: 2,
        capabilities: { canUpdate: true },
      })
      .mockRejectedValueOnce(new Error("加载失败")),
    list: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    scenes: vi.fn(),
    fields: vi.fn(),
    create: vi.fn(),
  };
  const { result, unmount } = renderHook(() =>
    useDesignSession({
      api,
      rights: { create: true, read: true, update: true, delete: true },
      initial: { mode: "open", id: a.id },
    }),
  );
  await act(async () => {
    await result.current.navigate({ mode: "open", id: b.id });
  });
  await act(async () => {
    slow.resolve({ ...a.draft, id: a.id, version: 1, capabilities: { canUpdate: true } });
  });
  expect(result.current.saved).toEqual({ id: b.id, version: 2 });
  act(() => result.current.change({ ...result.current.draft, name: "保留当前修改" }));
  act(() => {
    void result.current.navigate({ mode: "open", id: a.id });
  });
  await act(async () => {
    expect(await result.current.proceed(false)).toBe(false);
  });
  expect(result.current.draft.name).toBe("保留当前修改");
  const leaving = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  expect(leaving()).toBe(false);
  unmount();
  expect(leaving()).toBe(true);
});
