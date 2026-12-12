import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { ChatMessageBubble } from "./chat-message";

it("renders a streamed code block before its closing fence and preserves literal code", () => {
  const initial = "**说明**和 `value`\n\n```html\n<script>**literal**</script>";
  const { rerender } = render(
    <ChatMessageBubble author="assistant" content={initial} status="generating" />,
  );
  expect(screen.getByText("说明").tagName).toBe("STRONG");
  expect(screen.getByText("value").tagName).toBe("CODE");
  expect(screen.getByText("html")).toBeInTheDocument();
  expect(screen.getByText("<script>**literal**</script>").closest("pre")).toBeInTheDocument();
  rerender(
    <ChatMessageBubble
      author="assistant"
      content={[initial, "```", "完成"].join("\n")}
      status="completed"
    />,
  );
  expect(screen.getByText("完成").tagName).toBe("P");
  expect(screen.queryByRole("status")).toBeNull();
});

it("keeps formatting characters in the user's own message", () => {
  render(<ChatMessageBubble author="user" content="**原文**" status="completed" />);
  expect(screen.getByRole("article", { name: "我的消息" })).toHaveTextContent("**原文**");
});

it("renders structured Markdown and GFM tables in assistant replies", async () => {
  const user = userEvent.setup();
  const content = [
    "## 本月账单",
    "",
    "- 查看[明细](https://example.com/bills)",
    "- 核对金额",
    "",
    "> 仅供参考",
    "",
    "| 房间 | 金额 |",
    "| --- | ---: |",
    "| A101 | 1200.00 |",
  ].join("\n");
  render(<ChatMessageBubble author="assistant" content={content} status="completed" />);
  expect(screen.getByRole("heading", { level: 2, name: "本月账单" })).toBeInTheDocument();
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByText("仅供参考").closest("blockquote")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "金额" })).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "1200.00" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "明细" }));
  expect(await screen.findByText("打开外部链接？")).toBeInTheDocument();
  expect(screen.getByText("https://example.com/bills")).toBeInTheDocument();
});

it("keeps partial Markdown readable after an interruption", () => {
  const content = "### 统计\n\n```\nA101";
  const { rerender } = render(
    <ChatMessageBubble author="assistant" content={content} status="generating" />,
  );
  expect(screen.getByRole("status")).toHaveTextContent("正在回复");
  rerender(<ChatMessageBubble author="assistant" content={content} status="interrupted" />);
  expect(screen.getByRole("heading", { name: "统计" })).toBeInTheDocument();
  expect(screen.getByText("A101").closest("pre")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("已中断");
});

it("does not embed raw HTML or automatically request external images", () => {
  const content =
    '<iframe src="https://example.com"></iframe>\n\n![收据](https://example.com/a.png)';
  const { container } = render(
    <ChatMessageBubble author="assistant" content={content} status="completed" />,
  );
  expect(container.querySelector("iframe, img")).toBeNull();
  expect(screen.getByText("收据")).toBeInTheDocument();
});
