import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { JsonDetail, LogDetailPanel } from "./log-detail";

it("JSON 默认展开，键盘收起后仍可复制，再次展开保留内容", async () => {
  const user = userEvent.setup();
  const value = { note: "待核对的记录" };
  render(<JsonDetail value={value} />);
  const toggle = screen.getByRole("button", { name: "查看 JSON", expanded: true });
  expect(screen.getByText(/待核对的记录/)).toBeVisible();
  toggle.focus();
  await user.keyboard("{Enter}");
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText(/待核对的记录/)).toBeNull();
  await user.click(screen.getByRole("button", { name: "复制详情" }));
  expect(await navigator.clipboard.readText()).toBe(JSON.stringify(value, null, 2));
  await user.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText(/待核对的记录/)).toBeVisible();
});

it("只展示纯文本，剪贴板不可用时保留手动复制内容", async () => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(Error()) },
  });
  const { container } = render(<JsonDetail value={{ content: "<img src=x>" }} />);
  expect(container.querySelector("img")).toBeNull();
  fireEvent.click(screen.getByText("复制详情"));
  expect(await screen.findByText(/请手动复制/)).toBeTruthy();
  expect(screen.getByText(/<img src=x>/)).toBeTruthy();
});

it("单独复制完整追踪编号，切换身份后不显示前一账号的详情", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const client = new QueryClient();
  const traceId = "12345678901234567890123456789012";
  const detail = vi
    .fn()
    .mockResolvedValueOnce({ payload: { note: "仅账号甲可见" } })
    .mockRejectedValueOnce(Error("无权限"));
  const api = {
    detail,
    trace: vi.fn().mockResolvedValue({ items: [], truncated: false }),
    list: vi.fn(),
  };
  const panel = (owner: string) => (
    <QueryClientProvider client={client}>
      <LogDetailPanel api={api} owner={owner} id="a" traceId={traceId} />
    </QueryClientProvider>
  );
  const view = render(panel("甲"));
  await screen.findByText(/仅账号甲可见/);
  fireEvent.click(screen.getByRole("button", { name: "复制追踪编号" }));
  expect(await screen.findByText("已复制")).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(traceId);
  view.rerender(panel("乙"));
  expect(screen.queryByText(/仅账号甲可见/)).toBeNull();
  expect(await screen.findByText("无权限")).toBeTruthy();
});
