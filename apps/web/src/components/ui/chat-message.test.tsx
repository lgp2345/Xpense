import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ChatMessageBubble } from "./chat-message";

it("renders a streamed code block before its closing fence and preserves literal code", () => {
  const initial = "**说明**和 `value`\n\n```html\n<script>**literal**</script>";
  const { rerender } = render(
    <ChatMessageBubble author="assistant" content={initial} status="generating" />,
  );
  expect(screen.getByText("说明").tagName).toBe("STRONG");
  expect(screen.getByText("value").tagName).toBe("CODE");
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
