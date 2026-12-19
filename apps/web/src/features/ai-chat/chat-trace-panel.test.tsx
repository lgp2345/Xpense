import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ChatTracePanel } from "./chat-trace-panel";

it("仅按需获取调试信息，身份变化清空摘要", async () => {
  const trace = vi.fn().mockResolvedValue({
    traceId: "trace-secret",
    inputTokens: null,
    outputTokens: null,
    calls: [],
    request: "private",
  });
  const client = new QueryClient();
  const view = (identity: string) => (
    <QueryClientProvider client={client}>
      <ChatTracePanel api={{ trace }} space="organization" identity={identity} messageId="msg" />
    </QueryClientProvider>
  );
  const ui = render(view("first"));
  expect(trace).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("查看调试摘要"));
  await screen.findByText(/trace-secret/);
  expect(screen.getByText(/输入.*不可用.*输出.*不可用/)).toBeVisible();
  expect(screen.queryByText(/private/)).toBeNull();
  ui.rerender(view("second"));
  expect(screen.queryByText(/trace-secret/)).toBeNull();
  expect(trace).toHaveBeenCalledTimes(1);
});
