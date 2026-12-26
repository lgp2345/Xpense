import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import * as actions from "./pdf-actions";
import { PrintPreviewDialog } from "./print-preview-dialog";

const target = {
  businessId: "bill",
  billNumber: "abc",
  sceneCode: "rental.bill.collection" as const,
};
const props = { target, authorized: true, contextKey: "a", onClose: vi.fn() };
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("无候选不请求文件", async () => {
  const api = {
    available: vi.fn().mockResolvedValue({ items: [], total: 0, preferredTemplate: null }),
    preview: vi.fn(),
  };
  render(<PrintPreviewDialog {...props} api={api} />);
  expect(await screen.findByText("暂无可用打印模板，请联系管理员进行配置")).toBeVisible();
  expect(api.preview).not.toHaveBeenCalled();
});
it("同一份文件加载后才允许打印，关闭回收", async () => {
  const item = {
    name: "标准账单收款单",
    source: "system",
    id: "a",
    width: 241,
    height: 140,
    version: 1,
  };
  const api = {
    available: vi.fn().mockResolvedValue({ items: [item], total: 1, preferredTemplate: item }),
    preview: vi.fn().mockResolvedValue(new Blob()),
  };
  const print = vi.spyOn(actions, "printPdf").mockImplementation(() => {});
  const download = vi.spyOn(actions, "downloadPdf").mockImplementation(() => {});
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL = () => "blob:one";
      static override revokeObjectURL = revoke;
    },
  );
  const view = render(<PrintPreviewDialog {...props} api={api} />);
  const frame = await screen.findByTitle("收款单 PDF 预览");
  const button = screen.getByRole("button", { name: "确认打印" });
  expect(button).toBeDisabled();
  fireEvent.load(frame);
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  fireEvent.click(screen.getByRole("button", { name: "下载 PDF" }));
  expect(print).toHaveBeenCalledWith("blob:one");
  expect(download).toHaveBeenCalledWith("blob:one", "abc.pdf");
  expect(api.preview).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(revoke).toHaveBeenCalledWith("blob:one");
});
