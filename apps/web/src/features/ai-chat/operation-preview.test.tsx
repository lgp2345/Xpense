import { fireEvent, render, screen } from "@testing-library/react";
import type { ChatTaskPreview } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { OperationPreview } from "./operation-preview";

const task: ChatTaskPreview = {
  id: crypto.randomUUID(),
  conversationId: crypto.randomUUID(),
  action: "entry.create",
  status: "pending",
  revision: 2,
  values: { amountMinor: 1500, kind: "expense", occurredOn: "2026-12-01", categoryKey: "food" },
  origins: {},
  lastEditedAt: "2026-12-01",
};
it("预览勾选后才可确认，超时不自动重试", async () => {
  const api = {
    confirm: vi.fn().mockRejectedValue(Error("timeout")),
    update: vi.fn(),
    restore: vi.fn(),
  };
  render(<OperationPreview task={task} api={api} onChange={vi.fn()} />);
  expect(screen.getByText("确认执行").closest("button")).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("确认执行"));
  await screen.findByText(/结果未知/);
  expect(api.confirm).toHaveBeenCalledOnce();
  expect(api.confirm.mock.calls[0]?.[0]).toMatchObject({
    id: task.id,
    revision: 2,
    selected: [task.id],
  });
});
it("删除二次确认取消时不提交", async () => {
  const api = { confirm: vi.fn(), update: vi.fn(), restore: vi.fn() };
  render(
    <OperationPreview task={{ ...task, action: "entry.delete" }} api={api} onChange={vi.fn()} />,
  );
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("确认执行"));
  fireEvent.click(await screen.findByText("取消"));
  expect(api.confirm).not.toHaveBeenCalled();
});
it("删除空间须展示当前对象并再次确认", async () => {
  const api = { confirm: vi.fn(), update: vi.fn(), restore: vi.fn() };
  render(
    <OperationPreview
      task={{
        ...task,
        action: "space.delete",
        values: { id: task.id, context: { current: { name: "东楼101室" } } },
      }}
      api={api}
      onChange={vi.fn()}
    />,
  );
  expect(screen.getByText(/东楼101室/)).toBeInTheDocument();
  expect(screen.queryByText(/缺少金额/)).toBeNull();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("确认执行"));
  fireEvent.click(await screen.findByText("取消"));
  expect(api.confirm).not.toHaveBeenCalled();
});
it("退款必须再次确认，超时不自动重发", async () => {
  const api = {
    confirm: vi.fn().mockRejectedValue(Error("timeout")),
    restore: vi.fn(),
    update: vi.fn(),
  };
  render(
    <OperationPreview
      task={{
        ...task,
        action: "cash.refund",
        values: { context: { amountMinor: 500, currencyCode: "CNY" } },
      }}
      api={api}
      onChange={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("确认执行"));
  expect(api.confirm).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText("确认办理"));
  await screen.findByText(/结果未知/);
  expect(api.confirm).toHaveBeenCalledOnce();
  expect(screen.getByText("确认执行").closest("button")).toBeDisabled();
});
it("资金卡按币种显示金额，刷新重新核对并取消勾选", async () => {
  const api = { confirm: vi.fn(), update: vi.fn().mockResolvedValue({}), restore: vi.fn() };
  const onChange = vi.fn();
  render(
    <OperationPreview
      task={{
        ...task,
        action: "cash.deposit",
        values: { context: { amountMinor: 123456, currencyCode: "CNY" } },
      }}
      api={api}
      onChange={onChange}
    />,
  );
  expect(screen.getByText(/1234\.56/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("重新预览"));
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledOnce());
  expect(api.update).toHaveBeenCalledWith({ id: task.id, revision: task.revision, values: {} });
  expect(api.confirm).not.toHaveBeenCalled();
  expect(screen.getByText("确认执行").closest("button")).toBeDisabled();
});
