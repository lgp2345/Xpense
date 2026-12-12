import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PermissionKey } from "@xpense/shared";
import { format } from "date-fns";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import type { AuditLogRecord, IamApi } from "../../services/iam-api";
import type { AuditLogSearch } from "./audit-log-filters";
import { AuditLogsPage } from "./audit-logs-page";

const auditLog: AuditLogRecord = {
  id: "log-1",
  organizationId: "org-1",
  actorUserId: "user-1",
  action: "role.permissions.changed",
  targetType: "role",
  targetId: "role-1",
  result: "succeeded",
  createdAt: "2026-07-04T00:00:00.000Z",
  metadata: {
    added: ["roles:update"],
    refreshToken: "must-not-render",
    nested: { access_token: "also-must-not-render" },
  },
  requestId: "request-1",
};

type AuditLogsApi = Pick<IamApi, "listAuditLogs">;

function createAuditLogsApi(overrides: Partial<AuditLogsApi> = {}): AuditLogsApi {
  return {
    listAuditLogs: vi.fn().mockResolvedValue([auditLog]),
    ...overrides,
  };
}

function renderAuditLogsPage(
  permissions: PermissionKey[],
  options: {
    api?: AuditLogsApi;
    logs?: AuditLogRecord[];
    search?: AuditLogSearch;
    onSearchChange?: (search: AuditLogSearch) => void;
  } = {},
) {
  render(
    <AuditLogsPage
      api={options.api}
      logs={options.logs}
      permissions={permissions}
      search={options.search}
      onSearchChange={options.onSearchChange}
    />,
  );
}

describe("AuditLogsPage", () => {
  it("使用横线日期显示本地审计时间", () => {
    renderAuditLogsPage(["audit_logs:read"], {
      logs: [{ ...auditLog, createdAt: new Date(2026, 0, 2, 3, 4).toISOString() }],
    });
    expect(screen.getByText("2026-01-02 03:04")).toBeInTheDocument();
  });

  it("keeps pagination disabled while retrying a failed page request", async () => {
    const user = userEvent.setup();
    let resolveRetry!: (rows: AuditLogRecord[]) => void;
    const api = createAuditLogsApi({
      listAuditLogs: vi
        .fn()
        .mockRejectedValueOnce(new Error("unavailable"))
        .mockImplementationOnce(
          () =>
            new Promise<AuditLogRecord[]>((resolve) => {
              resolveRetry = resolve;
            }),
        ),
    });
    renderAuditLogsPage(["audit_logs:read"], { api, search: { page: 2 } });
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(screen.queryByRole("button", { name: "上一页" })).not.toBeInTheDocument();
    expect(screen.getByText("正在加载审计日志...")).toBeInTheDocument();
    resolveRetry([auditLog]);
    expect(await screen.findByRole("button", { name: "上一页" })).toBeEnabled();
  });

  it("uses page-owned page size and only organization-wide audit filters", async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    renderAuditLogsPage(["audit_logs:read"], {
      logs: [auditLog],
      search: { page: 3, action: "role.permissions.changed" },
      onSearchChange,
    });
    expect(screen.queryByPlaceholderText("搜索操作...")).not.toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "每页行数" }));
    await user.click(await screen.findByRole("option", { name: "20" }));
    expect(onSearchChange).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
      action: "role.permissions.changed",
    });
  });

  it("renders audit actions and target fields without sensitive metadata", () => {
    renderAuditLogsPage(["audit_logs:read"], { logs: [auditLog] });

    expect(screen.getByText("role.permissions.changed")).toBeInTheDocument();
    expect(screen.getByText("role-1")).toBeInTheDocument();
    expect(screen.getByText(/added: 1 项/)).toBeInTheDocument();
    expect(
      screen.queryByText(/refreshToken|must-not-render|access_token|also-must-not-render/i),
    ).not.toBeInTheDocument();
  });

  it("does not request or render audit data without audit_logs.read", () => {
    const api = createAuditLogsApi();

    renderAuditLogsPage([], { api });

    expect(api.listAuditLogs).not.toHaveBeenCalled();
    expect(screen.queryByText("role.permissions.changed")).not.toBeInTheDocument();
    expect(screen.getByText("你没有查看审计日志的权限。")).toBeInTheDocument();
  });

  it("shows the empty state when no logs match", () => {
    renderAuditLogsPage(["audit_logs:read"], { logs: [] });

    expect(screen.getByText("没有匹配的审计日志。")).toBeInTheDocument();
  });

  it("shows a safe error and allows retrying a failed load", async () => {
    const user = userEvent.setup();
    const api = createAuditLogsApi({
      listAuditLogs: vi
        .fn()
        .mockRejectedValueOnce(new Error("authorization=secret"))
        .mockResolvedValueOnce([auditLog]),
    });

    render(<AuditLogsPage api={api} permissions={["audit_logs:read"]} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("加载审计日志失败，请稍后重试。");
    expect(screen.queryByText(/authorization=secret/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "重试" }));

    expect(await screen.findByText("role.permissions.changed")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("restores filters from search, preserves other values, and resets the page on change", async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    function SearchHarness() {
      const [search, setSearch] = useState<AuditLogSearch>({
        action: "role.created",
        targetType: "role",
      });

      return (
        <AuditLogsPage
          logs={[]}
          permissions={["audit_logs:read"]}
          search={search}
          onSearchChange={(nextSearch) => {
            onSearchChange(nextSearch);
            setSearch(nextSearch);
          }}
        />
      );
    }

    render(<SearchHarness />);

    expect(screen.getByRole("textbox", { name: "操作" })).toHaveValue("role.created");
    expect(screen.getByRole("textbox", { name: "目标类型" })).toHaveValue("role");

    await user.clear(screen.getByRole("textbox", { name: "操作" }));
    await user.type(screen.getByRole("textbox", { name: "操作" }), "member.disabled");

    expect(onSearchChange).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "查询" }));
    expect(onSearchChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: "member.disabled",
        targetType: "role",
        page: undefined,
      }),
    );
  });

  it("clears empty filter values from the search state", async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    function SearchHarness() {
      const [search, setSearch] = useState<AuditLogSearch>({
        action: "role.created",
        targetType: "role",
      });

      return (
        <AuditLogsPage
          logs={[]}
          permissions={["audit_logs:read"]}
          search={search}
          onSearchChange={(nextSearch) => {
            onSearchChange(nextSearch);
            setSearch(nextSearch);
          }}
        />
      );
    }

    render(<SearchHarness />);

    await user.clear(screen.getByRole("textbox", { name: "操作" }));

    expect(onSearchChange).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "查询" }));
    expect(onSearchChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: undefined,
        targetType: "role",
        page: undefined,
      }),
    );
  });

  it("filters with a date range and keeps other search values", async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    function SearchHarness() {
      const [search, setSearch] = useState<AuditLogSearch>({
        action: "role.created",
        from: "2026-08-01",
      });

      return (
        <AuditLogsPage
          logs={[]}
          permissions={["audit_logs:read"]}
          search={search}
          onSearchChange={(nextSearch) => {
            onSearchChange(nextSearch);
            setSearch(nextSearch);
          }}
        />
      );
    }

    render(<SearchHarness />);

    const trigger = screen.getByRole("button", { name: "日期范围" });
    expect(trigger).toHaveTextContent("2026-08-01 -");
    await user.click(trigger);
    await screen.findByRole("grid");
    const endDay = screen
      .getAllByRole("button")
      .find((button) => button.dataset.day === new Date(2026, 7, 15).toLocaleDateString());
    await user.click(endDay as HTMLButtonElement);

    expect(onSearchChange).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "查询" }));
    expect(onSearchChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: "role.created",
        from: "2026-08-01",
        to: "2026-08-15",
        page: undefined,
      }),
    );
  });

  it("clears both date range bounds", async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    function SearchHarness() {
      const [search, setSearch] = useState<AuditLogSearch>({
        from: "2026-07-04",
        to: "2026-07-31",
      });

      return (
        <AuditLogsPage
          logs={[]}
          permissions={["audit_logs:read"]}
          search={search}
          onSearchChange={(nextSearch) => {
            onSearchChange(nextSearch);
            setSearch(nextSearch);
          }}
        />
      );
    }

    render(<SearchHarness />);

    expect(screen.getByRole("button", { name: "日期范围" })).toHaveTextContent(
      "2026-07-04 - 2026-07-31",
    );
    await user.click(screen.getByRole("button", { name: "清除日期范围" }));

    expect(onSearchChange).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "查询" }));
    expect(onSearchChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        from: undefined,
        to: undefined,
        page: undefined,
      }),
    );
  });

  it("selects a date range from the calendar popover", async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    function SearchHarness() {
      const [search, setSearch] = useState<AuditLogSearch>({});

      return (
        <AuditLogsPage
          logs={[]}
          permissions={["audit_logs:read"]}
          search={search}
          onSearchChange={(nextSearch) => {
            onSearchChange(nextSearch);
            setSearch(nextSearch);
          }}
        />
      );
    }

    render(<SearchHarness />);

    await user.click(screen.getByRole("button", { name: "日期范围" }));
    await screen.findByRole("grid");

    const now = new Date();
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const secondOfMonth = new Date(now.getFullYear(), now.getMonth(), 2);
    const startDay = screen
      .getAllByRole("button")
      .find((button) => button.getAttribute("data-day") === firstOfMonth.toLocaleDateString());
    expect(startDay).toBeDefined();
    await user.click(startDay as HTMLButtonElement);

    const endDay = screen
      .getAllByRole("button")
      .find((button) => button.getAttribute("data-day") === secondOfMonth.toLocaleDateString());
    expect(endDay).toBeDefined();
    await user.click(endDay as HTMLButtonElement);

    expect(onSearchChange).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "查询" }));
    expect(onSearchChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        from: format(firstOfMonth, "yyyy-MM-dd"),
        to: format(secondOfMonth, "yyyy-MM-dd"),
        page: undefined,
      }),
    );
  });

  it("pages through the audit log list", async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    function SearchHarness() {
      const [search, setSearch] = useState<AuditLogSearch>({});

      return (
        <AuditLogsPage
          logs={[auditLog]}
          permissions={["audit_logs:read"]}
          search={search}
          onSearchChange={(nextSearch) => {
            onSearchChange(nextSearch);
            setSearch(nextSearch);
          }}
        />
      );
    }

    render(<SearchHarness />);

    await user.click(screen.getByRole("button", { name: "下一页" }));
    expect(onSearchChange).toHaveBeenLastCalledWith({ page: 2 });

    await user.click(screen.getByRole("button", { name: "上一页" }));
    expect(onSearchChange).toHaveBeenLastCalledWith({ page: 1 });
  });
});

it("相同审计筛选重复查询和重置都只请求一次", async () => {
  const api = createAuditLogsApi();
  const user = userEvent.setup();
  function AuditHarness() {
    const [search, setSearch] = useState<AuditLogSearch>({ page: 1 });
    return (
      <AuditLogsPage
        permissions={["audit_logs:read"]}
        api={api}
        search={search}
        onSearchChange={(next) =>
          setSearch((current) => (next.action === current.action ? current : next))
        }
      />
    );
  }
  render(<AuditHarness />);
  await screen.findByText(auditLog.action);
  await user.click(screen.getByRole("button", { name: "查询" }));
  expect(api.listAuditLogs).toHaveBeenCalledTimes(2);
  await user.click(screen.getByRole("button", { name: "重置" }));
  expect(api.listAuditLogs).toHaveBeenCalledTimes(3);
  await user.type(screen.getByLabelText("操作"), "role.created");
  await user.click(screen.getByRole("button", { name: "查询" }));
  expect(api.listAuditLogs).toHaveBeenCalledTimes(4);
  expect(api.listAuditLogs).toHaveBeenLastCalledWith(
    expect.objectContaining({ page: 1, action: "role.created" }),
  );
});
