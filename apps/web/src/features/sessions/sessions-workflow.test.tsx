import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PermissionKey } from "@xpense/shared";
import { describe, expect, it, vi } from "vitest";
import { renderWithQueryClient as render } from "@/test/render-with-query-client";

import type { AuthApi, SessionResponse } from "../../services/auth-api";
import { SessionsPage } from "./sessions-page";

const currentSession = {
  id: "session-1",
  clientType: "web_pc",
  status: "active",
  lastUsedAt: null,
} satisfies Pick<SessionResponse, "id" | "clientType" | "status" | "lastUsedAt">;

const otherSession = {
  id: "session-2",
  clientType: "app_ios",
  status: "active",
  lastUsedAt: "2026-07-04T08:00:00.000Z",
} satisfies Pick<SessionResponse, "id" | "clientType" | "status" | "lastUsedAt">;

type SessionsApi = Pick<AuthApi, "listSessions" | "revokeAllSessions" | "revokeSession">;

function createSessionsApi(overrides: Partial<SessionsApi> = {}): SessionsApi {
  return {
    listSessions: vi.fn().mockResolvedValue([currentSession, otherSession]),
    revokeAllSessions: vi.fn().mockResolvedValue(undefined),
    revokeSession: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function renderSessionsPage(
  permissions: PermissionKey[],
  options: {
    api?: SessionsApi;
    currentSessionId?: string;
    onCurrentSessionRevoked?: () => void;
    sessions?: Pick<SessionResponse, "id" | "clientType" | "status" | "lastUsedAt">[];
  } = {},
) {
  render(
    <SessionsPage
      api={
        options.api ??
        createSessionsApi({
          listSessions: vi
            .fn()
            .mockResolvedValue(options.sessions ?? [currentSession, otherSession]),
        })
      }
      currentSessionId={options.currentSessionId ?? "session-1"}
      onCurrentSessionRevoked={options.onCurrentSessionRevoked}
      permissions={permissions}
      sessions={options.sessions ?? [currentSession, otherSession]}
    />,
  );
}

describe("SessionsPage", () => {
  it("使用横线日期显示本地最近使用时间并保留空值提示", async () => {
    const api = createSessionsApi({
      listSessions: vi
        .fn()
        .mockResolvedValue([
          currentSession,
          { ...otherSession, lastUsedAt: new Date(2026, 0, 2, 3, 4).toISOString() },
        ]),
    });
    render(<SessionsPage api={api} permissions={["sessions:read"]} />);
    expect(await screen.findByText("2026-01-02 03:04")).toBeInTheDocument();
    expect(screen.getByText("暂无记录")).toBeInTheDocument();
  });

  it("marks the current session", () => {
    render(
      <SessionsPage
        permissions={["sessions:read"]}
        currentSessionId="session-1"
        sessions={[{ id: "session-1", clientType: "web_pc", status: "active", lastUsedAt: null }]}
      />,
    );

    expect(screen.getByText("当前设备")).toBeInTheDocument();
  });

  it("shows the empty state when there are no sessions", () => {
    renderSessionsPage(["sessions:read"], { sessions: [] });

    expect(screen.getByText("当前没有可管理的会话。")).toBeInTheDocument();
  });

  it("hides revoke actions without sessions.revoke", () => {
    renderSessionsPage(["sessions:read"]);

    expect(screen.queryByRole("button", { name: "撤销 session-1" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "撤销 session-2" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "撤销全部会话" })).not.toBeInTheDocument();
  });

  it("requires confirmation before revoking one session", async () => {
    const user = userEvent.setup();
    const api = createSessionsApi();
    renderSessionsPage(["sessions:read", "sessions:revoke"], { api });

    await user.click(screen.getByRole("button", { name: "撤销 session-2" }));

    expect(screen.getByRole("alertdialog")).toHaveTextContent("确认撤销会话");
    expect(api.revokeSession).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "确认撤销" }));

    await waitFor(() => expect(api.revokeSession).toHaveBeenCalledWith("session-2"));
  });

  it("requires confirmation before revoking all sessions", async () => {
    const user = userEvent.setup();
    const api = createSessionsApi();
    renderSessionsPage(["sessions:read", "sessions:revoke"], { api });

    await user.click(screen.getByRole("button", { name: "撤销全部会话" }));

    expect(screen.getByRole("alertdialog")).toHaveTextContent("确认撤销全部会话");
    expect(api.revokeAllSessions).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "确认全部撤销" }));

    await waitFor(() => expect(api.revokeAllSessions).toHaveBeenCalledOnce());
  });

  it("ends the current local session without refreshing after its revocation succeeds", async () => {
    const user = userEvent.setup();
    const api = createSessionsApi();
    const onCurrentSessionRevoked = vi.fn();
    renderSessionsPage(["sessions:read", "sessions:revoke"], { api, onCurrentSessionRevoked });

    await user.click(screen.getByRole("button", { name: "撤销 session-1" }));
    await user.click(screen.getByRole("button", { name: "确认撤销" }));

    await waitFor(() => expect(onCurrentSessionRevoked).toHaveBeenCalledOnce());
    expect(api.revokeSession).toHaveBeenCalledWith("session-1");
    expect(api.listSessions).not.toHaveBeenCalled();
  });

  it("does not end the local session after revoking another device", async () => {
    const user = userEvent.setup();
    const api = createSessionsApi();
    const onCurrentSessionRevoked = vi.fn();
    renderSessionsPage(["sessions:read", "sessions:revoke"], { api, onCurrentSessionRevoked });

    await user.click(screen.getByRole("button", { name: "撤销 session-2" }));
    await user.click(screen.getByRole("button", { name: "确认撤销" }));

    await waitFor(() => expect(api.revokeSession).toHaveBeenCalledWith("session-2"));
    expect(onCurrentSessionRevoked).not.toHaveBeenCalled();
  });

  it("ends the current local session without refreshing after revoking all sessions succeeds", async () => {
    const user = userEvent.setup();
    const api = createSessionsApi();
    const onCurrentSessionRevoked = vi.fn();
    renderSessionsPage(["sessions:read", "sessions:revoke"], { api, onCurrentSessionRevoked });

    await user.click(screen.getByRole("button", { name: "撤销全部会话" }));
    await user.click(screen.getByRole("button", { name: "确认全部撤销" }));

    await waitFor(() => expect(onCurrentSessionRevoked).toHaveBeenCalledOnce());
    expect(api.revokeAllSessions).toHaveBeenCalledOnce();
    expect(api.listSessions).not.toHaveBeenCalled();
  });

  it("keeps the row visible and shows a safe error when revoking a session fails", async () => {
    const user = userEvent.setup();
    const api = createSessionsApi({
      revokeSession: vi.fn().mockRejectedValue(new Error("authorization=secret")),
    });
    renderSessionsPage(["sessions:read", "sessions:revoke"], { api });

    await user.click(screen.getByRole("button", { name: "撤销 session-2" }));
    await user.click(screen.getByRole("button", { name: "确认撤销" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("撤销会话失败，请稍后刷新列表。");
    expect(screen.getByRole("button", { name: "撤销 session-2" })).toBeInTheDocument();
    expect(screen.queryByText(/authorization=secret/i)).not.toBeInTheDocument();
  });

  it("reports a successful revocation separately when refreshing the list fails", async () => {
    const user = userEvent.setup();
    const api = createSessionsApi({
      listSessions: vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce([]),
    });
    renderSessionsPage(["sessions:read", "sessions:revoke"], { api });

    await user.click(screen.getByRole("button", { name: "撤销 session-2" }));
    await user.click(screen.getByRole("button", { name: "确认撤销" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "会话已撤销，但列表刷新失败，请稍后刷新。",
    );
    expect(api.revokeSession).toHaveBeenCalledWith("session-2");
    expect(screen.getByRole("button", { name: "刷新列表" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "刷新列表" }));

    await waitFor(() => expect(api.revokeSession).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("shows a safe error and allows retrying a failed initial load", async () => {
    const user = userEvent.setup();
    const api = createSessionsApi({
      listSessions: vi
        .fn()
        .mockRejectedValueOnce(new Error("authorization=secret"))
        .mockResolvedValueOnce([currentSession]),
    });

    render(<SessionsPage api={api} currentSessionId="session-1" permissions={["sessions:read"]} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("加载会话列表失败，请稍后重试。");
    expect(screen.queryByText(/authorization=secret/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "重试" }));

    expect(await screen.findByText("当前设备")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});

it("会话状态单选仅查询后生效，全部和重置恢复有效及已撤销会话", async () => {
  const user = userEvent.setup();
  renderSessionsPage(["sessions:read"], {
    sessions: [currentSession, { ...otherSession, status: "revoked" }],
  });
  const status = screen.getByRole("combobox", { name: "状态" });
  const table = screen.getByRole("table");
  await user.click(status);
  await user.click(await screen.findByRole("option", { name: "有效" }));
  expect(table).toHaveTextContent("已撤销");
  await user.click(screen.getByRole("button", { name: "查询" }));
  expect(table).not.toHaveTextContent("已撤销");
  await user.click(status);
  await user.click(await screen.findByRole("option", { name: "已撤销" }));
  await user.click(screen.getByRole("button", { name: "查询" }));
  expect(table).toHaveTextContent("已撤销");
  expect(table).not.toHaveTextContent("有效");
  await user.click(status);
  await user.click(await screen.findByRole("option", { name: "全部状态" }));
  await user.click(screen.getByRole("button", { name: "查询" }));
  expect(table).toHaveTextContent("有效");
  expect(table).toHaveTextContent("已撤销");
  await user.click(screen.getByRole("button", { name: "重置" }));
  expect(status).toHaveTextContent("全部状态");
});

it("会话查询期间禁止重复提交，重置后也加载最新数据", async () => {
  const user = userEvent.setup();
  const next = Promise.withResolvers<(typeof currentSession)[]>();
  const api = createSessionsApi({
    listSessions: vi.fn().mockReturnValueOnce(next.promise).mockResolvedValue([otherSession]),
  });
  renderSessionsPage(["sessions:read"], { api });
  const search = screen.getByRole("button", { name: "查询" });
  const reset = screen.getByRole("button", { name: "重置" });
  await user.click(search);
  await waitFor(() => expect(search).toBeDisabled());
  expect(reset).toBeDisabled();
  await user.click(search);
  await user.type(screen.getByLabelText("关键词"), "{Enter}");
  expect(api.listSessions).toHaveBeenCalledTimes(1);
  next.resolve([currentSession]);
  await waitFor(() => expect(reset).toBeEnabled());
  expect(screen.queryByText("iOS 应用")).not.toBeInTheDocument();
  await user.click(reset);
  expect(await screen.findByText("iOS 应用")).toBeVisible();
  expect(api.listSessions).toHaveBeenCalledTimes(2);
});

it("查询失败保留会话列表，重试得到空列表后仍可再次查询", async () => {
  const user = userEvent.setup();
  const api = createSessionsApi({
    listSessions: vi
      .fn()
      .mockRejectedValueOnce(new Error("private"))
      .mockResolvedValueOnce([])
      .mockResolvedValue([currentSession]),
  });
  renderSessionsPage(["sessions:read"], { api });
  await user.click(screen.getByRole("button", { name: "查询" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("加载会话列表失败");
  expect(screen.getByText("iOS 应用")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "重试" }));
  expect(await screen.findByText("当前没有可管理的会话。")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "查询" }));
  expect(await screen.findByText("桌面浏览器")).toBeVisible();
  expect(api.listSessions).toHaveBeenCalledTimes(3);
});
