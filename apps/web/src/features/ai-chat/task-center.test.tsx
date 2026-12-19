import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DeleteConversation } from "./task-center";

it.each([true, false])("删除会话明确传递取消剩余选择 %s", async (cancelRemaining) => {
  const removeConversation = vi.fn().mockResolvedValue({});
  render(
    <DeleteConversation
      id="chat"
      space="organization"
      api={{ removeConversation } as never}
      done={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByText("删除"));
  const checkbox = await screen.findByRole("checkbox");
  expect(checkbox).not.toBeChecked();
  if (cancelRemaining) fireEvent.click(checkbox);
  fireEvent.click(screen.getByText("确认删除"));
  expect(removeConversation).toHaveBeenCalledExactlyOnceWith({
    id: "chat",
    space: "organization",
    cancelRemaining,
  });
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import { BatchPanel } from "./batch-panel";

it("后台批次结束时更新任务和浮标，不刷新业务页", async () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const change = vi.fn();
  const prefix = ["ai-chat", "u", "organization"];
  const row = {
    id: "id",
    action: "space.create",
    conversationId: "chat",
    status: "queued",
    cursor: 0,
    total: 1,
    failed: 0,
  };
  render(
    <QueryClientProvider client={client}>
      <BatchPanel
        api={{ batches: async () => [row] } as never}
        tasks={[]}
        prefix={prefix}
        conversationId="chat"
        onChange={change}
      />
    </QueryClientProvider>,
  );
  await screen.findByText(/排队或执行中/);
  client.setQueryData([...prefix, "batches", "chat"], [{ ...row, status: "completed", cursor: 1 }]);
  await waitFor(() => expect(change).toHaveBeenCalledTimes(1));
  expect(invalidate).toHaveBeenCalledExactlyOnceWith({ queryKey: [...prefix, "task-count"] });
});
