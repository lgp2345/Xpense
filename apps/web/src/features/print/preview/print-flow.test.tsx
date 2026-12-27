import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PrintPreviewDialog } from "./print-preview-dialog";

it("首次生成失败可重试，取消预览不发出额外业务请求", async () => {
  const item = { name: "样单", id: "test", source: "system", version: 2, width: 241, height: 140 };
  const api = {
    available: vi.fn().mockResolvedValue({ items: [item], preferredTemplate: item, total: 1 }),
    preview: vi.fn().mockRejectedValueOnce(Error("生成失败")).mockResolvedValue(new Blob()),
  };
  const onClose = vi.fn();
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL = () => "blob:retry";
      static override revokeObjectURL = revoke;
    },
  );
  try {
    const view = render(
      <PrintPreviewDialog
        authorized
        contextKey="test"
        api={api}
        target={{ businessId: "bill", billNumber: "test", sceneCode: "rental.bill.collection" }}
        onClose={onClose}
      />,
    );
    fireEvent.click(await screen.findByText("重新生成"));
    await screen.findByTitle("收款单 PDF 预览");
    fireEvent.click(screen.getByText("取消"));
    expect(onClose).toHaveBeenCalledOnce();
    view.unmount();
    expect(revoke).toHaveBeenCalledWith("blob:retry");
    expect(api.preview).toHaveBeenCalledTimes(2);
    expect(api.preview.mock.calls[0]?.[0]).toEqual(api.preview.mock.calls[1]?.[0]);
  } finally {
    vi.unstubAllGlobals();
  }
});
