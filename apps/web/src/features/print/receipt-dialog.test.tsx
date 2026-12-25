import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { basicLayout, type ReceiptResult, type RentalCashEntry } from "@xpense/shared";
import { afterEach, expect, it, vi } from "vitest";
import { sample } from "./document-types/receipt/sample";
import { ReceiptDialog } from "./receipt-dialog";

vi.mock("./receipt-pdf", () => ({
  renderSheets: async () => ({ urls: ["blob:preview"], dispose: vi.fn() }),
}));
const choices = [{ id: "t", name: "租赁", isDefault: true }];
const doc = {
  layout: basicLayout,
  data: sample(2),
  templateId: "t",
  published: 1,
  version: 1 as const,
};
function open(result: ReceiptResult) {
  const receipt = vi.fn().mockResolvedValueOnce(result);
  const api = { receipt, templates: vi.fn() };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReceiptDialog
        entry={{ id: "r" } as RentalCashEntry}
        org="org"
        api={api}
        close={vi.fn()}
        refresh={vi.fn()}
        canPrint
      />
    </QueryClientProvider>,
  );
  return receipt;
}
afterEach(() => vi.restoreAllMocks());
it("零模板展示配置引导", async () => {
  open({ choices: [], revoked: false });
  expect(await screen.findByText("请先配置收款单打印模板")).toBeTruthy();
});
it("仅一个默认也要手选，确认后才打印，内容变化需要再核对", async () => {
  const user = userEvent.setup();
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  const receipt = open({ choices, revoked: false });
  expect(await screen.findByText("请选择打印模板")).toBeTruthy();
  expect(receipt).toHaveBeenCalledTimes(1);
  receipt
    .mockResolvedValueOnce({ choices, document: doc, token: "a" })
    .mockResolvedValueOnce({ choices, document: doc, token: "b" })
    .mockResolvedValueOnce({
      choices: [],
      document: { ...doc, data: Object.fromEntries(Object.entries(doc.data).reverse()) },
      snapshotId: "s",
    });
  await user.click(screen.getByRole("combobox"));
  await user.click(await screen.findByRole("option", { name: /租赁/ }));
  await screen.findByRole("img");
  await user.click(await screen.findByRole("button", { name: "确认出单并打印" }));
  expect(await screen.findByText(/重新核对/)).toBeTruthy();
  expect(print).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "确认出单并打印" }));
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  expect(await screen.findByRole("button", { name: "补打" })).toBeTruthy();
});
it("撤销后查看旧单不提供补打", async () => {
  open({ choices: [], revoked: true, document: doc, snapshotId: "old" });
  expect(await screen.findByText("收款已撤销")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "补打" })).toBeNull();
});
it("另一入口先确认不同版本时必须查看固化内容，不能打印原预览", async () => {
  const user = userEvent.setup();
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  const receipt = open({ choices, revoked: false });
  receipt
    .mockResolvedValueOnce({ choices, document: doc, token: "a" })
    .mockResolvedValueOnce({ choices: [], document: { ...doc, published: 2 }, snapshotId: "s" });
  await user.click(await screen.findByRole("combobox"));
  await user.click(await screen.findByRole("option", { name: /租赁/ }));
  await screen.findByRole("img");
  await user.click(await screen.findByRole("button", { name: "确认出单并打印" }));
  await screen.findByRole("button", { name: "补打" });
  expect(print).not.toHaveBeenCalled();
});

it("纸面文字溢出时禁止首次确认，避免固化无法打印的快照", async () => {
  const user = userEvent.setup();
  const receipt = open({ choices, revoked: false });
  receipt.mockResolvedValueOnce({ choices, document: doc, token: "a" });
  await user.click(await screen.findByRole("combobox"));
  await user.click(await screen.findByRole("option", { name: /租赁/ }));
  const submit = await screen.findByRole("button", { name: "确认出单并打印" });
  await screen.findByRole("img");
  const cell = document.querySelector(".receipt-paper span");
  if (!cell) throw new Error("预览缺少字段");
  Object.defineProperty(cell, "scrollHeight", { value: 999 });
  await user.click(submit);
  expect(receipt).toHaveBeenCalledTimes(2);
  expect(await screen.findByRole("alert")).toHaveTextContent("超出打印区域");
});
