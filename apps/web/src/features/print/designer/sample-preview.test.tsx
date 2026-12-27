import { render, screen } from "@testing-library/react";
import { standardTemplates } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { SamplePreview } from "./sample-preview";

const run = vi.hoisted(() => vi.fn().mockResolvedValue(new Uint8Array([1])));
vi.mock("./browser-runtime", () => ({ loadBrowserRuntime: async () => ({}) }));
vi.mock("@xpense/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@xpense/shared")>()),
  renderDocument: run,
}));
it("模拟预览使用未保存副本，关闭后释放对象地址", async () => {
  const source = standardTemplates()[0];
  if (!source) throw Error("缺少样单");
  const draft = { ...source.draft, name: "未保存的收款单" };
  const before = structuredClone(draft);
  const revoke = vi.fn();
  Object.assign(URL, { createObjectURL: () => "blob:example", revokeObjectURL: revoke });
  const view = render(<SamplePreview draft={draft} />);
  await screen.findByTitle("收款单 PDF 预览");
  expect(run.mock.calls[0]?.[1]).toEqual(draft);
  expect(run.mock.calls[0]?.[1]).not.toBe(draft);
  expect(draft).toEqual(before);
  view.unmount();
  expect(revoke).toHaveBeenCalledWith("blob:example");
});
