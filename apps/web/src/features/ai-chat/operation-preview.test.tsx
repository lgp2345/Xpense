import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

function editEntry(values = task.values) {
  const api = { confirm: vi.fn(), update: vi.fn().mockResolvedValue({}), restore: vi.fn() };
  render(<OperationPreview task={{ ...task, values }} api={api} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText("编辑"));
  return api.update;
}

it("编辑流水时显示原值，仅提交变动的日期和分类", async () => {
  const user = userEvent.setup();
  const update = editEntry();
  const date = screen.getByLabelText("记账日期");
  expect(date).toHaveValue("2026-12-01");
  expect(screen.getByRole("button", { name: "选择日期" })).toBeInTheDocument();
  const category = screen.getByRole("combobox", { name: "分类" });
  expect(category).toHaveTextContent("餐饮");
  fireEvent.change(date, { target: { value: "2026-12-02" } });
  await user.click(category);
  await user.click(await screen.findByRole("option", { name: "交通" }));
  await user.click(screen.getByText("更新预览"));
  expect(update).toHaveBeenCalledExactlyOnceWith({
    id: task.id,
    revision: 2,
    values: { occurredOn: "2026-12-02", categoryKey: "transport" },
  });
});

it("清空日期和分类后显式提交空值", async () => {
  const user = userEvent.setup();
  const update = editEntry();
  await user.clear(screen.getByLabelText("记账日期"));
  await user.click(screen.getByRole("combobox", { name: "分类" }));
  await user.click(await screen.findByRole("option", { name: "请选择分类" }));
  await user.click(screen.getByText("更新预览"));
  expect(update).toHaveBeenCalledExactlyOnceWith({
    id: task.id,
    revision: 2,
    values: { occurredOn: null, categoryKey: null },
  });
});

it("取消后重新编辑还原日期，非法日期失焦后不修改预览", async () => {
  const user = userEvent.setup();
  const update = editEntry();
  await user.clear(screen.getByLabelText("记账日期"));
  await user.click(screen.getByText("取消"));
  await user.click(screen.getByText("编辑"));
  const date = screen.getByLabelText("记账日期");
  expect(date).toHaveValue("2026-12-01");
  fireEvent.change(date, { target: { value: "2026-02-30" } });
  fireEvent.blur(date);
  expect(date).toHaveValue("2026-12-01");
  await user.click(screen.getByText("更新预览"));
  expect(screen.getByText("编辑")).toBeInTheDocument();
  expect(update).not.toHaveBeenCalled();
});

it("退款编辑不展示或提交关联支出分类", async () => {
  const user = userEvent.setup();
  const update = editEntry({ ...task.values, kind: "refund" });
  expect(screen.queryByRole("combobox", { name: "分类" })).toBeNull();
  await user.type(screen.getByLabelText("备注"), "部分退款");
  await user.click(screen.getByText("更新预览"));
  expect(update).toHaveBeenCalledExactlyOnceWith({
    id: task.id,
    revision: 2,
    values: { note: "部分退款" },
  });
});

it("直接按回车不能提交未通过日期校验的文字", async () => {
  const user = userEvent.setup();
  const update = editEntry();
  const date = screen.getByLabelText("记账日期");
  await user.click(date);
  fireEvent.change(date, { target: { value: "2026-13-01" } });
  await user.keyboard("{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("请填写有效的记账日期");
  expect(update).not.toHaveBeenCalled();
  await user.click(screen.getByText("取消"));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("暂停后保留预览并阻止新确认", async () => {
  const { Entitlement } = await import("./use-chat-entitlement");
  const api = { confirm: vi.fn(), restore: vi.fn(), update: vi.fn() };
  render(
    <Entitlement value={{ blocked: "服务已暂停" }}>
      <OperationPreview task={task} api={api} onChange={vi.fn()} />
    </Entitlement>,
  );
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.getByText("服务已暂停")).toBeVisible();
  expect(screen.queryByText("确认执行")).toBeNull();
  expect(api.confirm).not.toHaveBeenCalled();
});
