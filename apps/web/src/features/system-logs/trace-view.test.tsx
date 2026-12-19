import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { TraceView } from "./trace-view";

it("支持鼠标和键盘选择孤立节点，提示部分链路缺失", async () => {
  const user = userEvent.setup();
  const select = vi.fn();
  render(
    <TraceView
      trace={{
        items: [
          {
            id: "b",
            spanId: "b",
            parentSpanId: "a",
            startedAt: new Date(0).toISOString(),
            durationMs: 1,
            category: "ai",
          } as never,
        ],
        truncated: true,
      }}
      selected="b"
      onSelect={select}
    />,
  );
  fireEvent.click(screen.getByRole("button", { pressed: true }));
  expect(select).toHaveBeenCalledWith("b");
  select.mockClear();
  screen.getByRole("button", { pressed: true }).focus();
  await user.keyboard("{Enter}");
  expect(select).toHaveBeenCalledExactlyOnceWith("b");
  expect(screen.getByText(/部分/)).toBeTruthy();
});
