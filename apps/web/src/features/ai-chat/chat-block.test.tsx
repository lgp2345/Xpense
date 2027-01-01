import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ChatBlockView } from "./chat-block";

const snapshotId = crypto.randomUUID();
it("简单候选点击回传原序号和展示名称", () => {
  const onSelect = vi.fn();
  render(
    <ChatBlockView
      block={{
        type: "choice",
        snapshotId,
        options: [
          { ordinal: 1, label: "甲" },
          { ordinal: 2, label: "乙" },
        ],
      }}
      onSelect={onSelect}
    />,
  );
  expect(screen.queryByRole("searchbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "乙" }));
  expect(onSelect).toHaveBeenCalledWith({ reference: { snapshotId, ordinal: 2 }, label: "乙" });
});
it("六个候选分页搜索后仍指向原行", () => {
  const onSelect = vi.fn();
  render(
    <ChatBlockView
      block={{
        type: "choice",
        snapshotId,
        options: Array.from({ length: 6 }, (_, i) => ({ ordinal: i + 1, label: `楼${i + 1}` })),
      }}
      onSelect={onSelect}
    />,
  );
  expect(screen.queryByText("楼6")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "下一页" }));
  expect(screen.getByText("楼6")).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "6" } });
  fireEvent.click(screen.getByText("楼6"));
  expect(onSelect).toHaveBeenCalledWith({ reference: { snapshotId, ordinal: 6 }, label: "楼6" });
});
it.each([2, 5, 6])("复杂对象显示表格，%i 条按五条分页", (n) => {
  render(
    <ChatBlockView
      block={{
        type: "table",
        snapshotId,
        columns: ["房产", "房间"],
        rows: Array.from({ length: n }, (_, i) => ["甲", String(i)]),
      }}
      onSelect={vi.fn()}
    />,
  );
  expect(screen.getByRole("table")).toBeTruthy();
  expect(Boolean(screen.queryByRole("button", { name: "下一页" }))).toBe(n > 5);
  expect(screen.getByRole("searchbox")).toBeTruthy();
});
