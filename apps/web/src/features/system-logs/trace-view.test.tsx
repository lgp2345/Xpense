import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TraceView } from "./trace-view";

it("选择孤立节点，提示部分链路缺失", () => {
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
  expect(screen.getByText(/部分/)).toBeTruthy();
});
