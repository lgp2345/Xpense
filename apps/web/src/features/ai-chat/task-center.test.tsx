import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ChatTaskPreview } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { DeleteConversation, TaskCenter } from "./task-center";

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

const pending: ChatTaskPreview = {
  id: "one",
  conversationId: "chat",
  action: "space.create",
  status: "pending",
  revision: 2,
  values: { name: "101室" },
  origins: {},
  lastEditedAt: "2026-12-01",
};

it("任务中心区分暂无任务和筛选无结果，刷新后保留所选状态", async () => {
  const user = userEvent.setup();
  const list = vi.fn().mockResolvedValueOnce([]).mockResolvedValue([pending]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TaskCenter
        api={{ list, batches: async () => [] } as never}
        prefix={["tasks"]}
        ids={[]}
        open={vi.fn()}
      />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("暂无任务")).toBeInTheDocument();
  const filter = screen.getByRole("combobox", { name: "任务状态" });
  await user.click(filter);
  await user.click(await screen.findByRole("option", { name: "已完成" }));
  await user.click(screen.getByRole("button", { name: "刷新任务" }));
  expect(await screen.findByText("没有符合条件的任务")).toBeInTheDocument();
  expect(screen.queryByText("暂无任务")).toBeNull();
  await user.click(filter);
  await user.click(await screen.findByRole("option", { name: "全部状态" }));
  expect(screen.getByRole("button", { name: /新增空间 · 待确认/ })).toBeInTheDocument();
  expect(screen.queryByText("没有符合条件的任务")).toBeNull();
});

it("任务中心按状态筛选、展开详情并返回来源会话", async () => {
  const user = userEvent.setup();
  const open = vi.fn();
  const list = vi.fn().mockResolvedValue([pending, { ...pending, id: "two", status: "completed" }]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TaskCenter
        api={{ list, batches: async () => [] } as never}
        prefix={["tasks"]}
        ids={["chat"]}
        open={open}
      />
    </QueryClientProvider>,
  );
  const filter = screen.getByRole("combobox", { name: "任务状态" });
  expect(await screen.findByRole("button", { name: /新增空间 · 已完成/ })).toBeInTheDocument();
  await user.click(filter);
  await user.click(await screen.findByRole("option", { name: "待确认" }));
  expect(screen.queryByRole("button", { name: /新增空间 · 已完成/ })).toBeNull();
  const row = screen.getByRole("button", { name: /新增空间 · 待确认/ });
  expect(row).toHaveAttribute("aria-expanded", "false");
  await user.click(row);
  await user.click(await screen.findByRole("button", { name: "回到会话" }));
  expect(open).toHaveBeenCalledWith("chat");
  await user.click(filter);
  await user.click(await screen.findByRole("option", { name: "全部状态" }));
  expect(screen.getByRole("button", { name: /新增空间 · 已完成/ })).toBeInTheDocument();
});

it("批量核对只允许同类任务，折叠后保留选项并提交对应版本", async () => {
  const batch = vi.fn().mockResolvedValue({});
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BatchPanel
        api={{ batch, batches: async () => [] } as never}
        tasks={[pending, { ...pending, id: "two", action: "bill.period" }]}
        prefix={["tasks"]}
        conversationId="chat"
        onChange={vi.fn()}
      />
    </QueryClientProvider>,
  );
  const toggle = screen.getByRole("button", { name: /批量核对/ });
  await user.click(toggle);
  await user.click(await screen.findByRole("checkbox", { name: /新增空间/ }));
  await user.click(toggle);
  await user.click(toggle);
  expect(await screen.findByRole("checkbox", { name: /新增空间/ })).toBeChecked();
  await user.click(screen.getByRole("checkbox", { name: /生成周期账单/ }));
  expect(screen.getByRole("checkbox", { name: /生成周期账单/ })).not.toBeChecked();
  await user.click(screen.getByRole("button", { name: "确认执行所选 1 项" }));
  expect(batch).toHaveBeenCalledExactlyOnceWith({
    conversationId: "chat",
    items: [{ id: "one", revision: 2 }],
  });
});
