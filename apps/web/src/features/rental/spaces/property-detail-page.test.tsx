import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RentalContractPage, RentalPropertyDetail, RentalSpaceNode } from "@xpense/shared";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../services/api-client";
import type { RentalApi } from "../../../services/rental-api";
import { PropertyDetailPage } from "./property-detail-page";

const detail: RentalPropertyDetail = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  name: "阳光公寓",
  type: "apartment_building",
  customTypeName: null,
  countryCode: "CN",
  province: "广东省",
  city: "深圳市",
  district: "南山区",
  addressLine: "科技园路 88 号",
  isActive: false,
  spaceCount: 12,
  rentableSpaceCount: 10,
  activeContractCount: 0,
  upcomingContractCount: 0,
  expiringSoonContractCount: 0,
  note: "临近地铁",
  createdAt: "2026-08-01T00:00:00.000Z",
  updatedAt: "2026-08-26T00:00:00.000Z",
};

const building = {
  id: "building-a",
  propertyId: detail.id,
  parentId: null,
  name: "A 座",
  code: null,
  type: "building" as const,
  customTypeName: null,
  isRentable: false,
  isActive: true,
  isEffectivelyActive: true,
  sortOrder: 0,
  hasChildren: true,
  leaseStatus: "vacant" as const,
  hasUpcomingContract: false,
  leaseBlockedReason: null,
};

const inactiveRoom = {
  id: "room-101",
  propertyId: detail.id,
  parentId: "building-a",
  name: "101",
  code: "A-101",
  type: "room" as const,
  customTypeName: null,
  isRentable: true,
  isActive: true,
  isEffectivelyActive: false,
  sortOrder: 0,
  hasChildren: false,
  leaseStatus: "vacant" as const,
  hasUpcomingContract: false,
  leaseBlockedReason: null,
};

const contractPage: RentalContractPage = {
  items: [
    {
      id: "423e4567-e89b-42d3-a456-426614174000",
      propertyId: detail.id,
      propertyName: detail.name,
      contractNumber: "HT-001",
      externalContractNumber: null,
      lifecycleStatus: "confirmed",
      displayStatus: "active",
      startDate: "2026-08-01",
      endDate: "2027-07-31",
      actualEndDate: null,
      rentAmountMinor: 100000,
      tenantNames: ["张三"],
      spaceNames: ["101"],
      updatedAt: "2026-08-01T00:00:00.000Z",
    },
  ],
  total: 11,
  page: 1,
  pageSize: 10,
};

function renderPage(
  api: Pick<RentalApi, "getProperty"> & Partial<RentalApi>,
  permissions: string[] = ["rental_spaces:read"],
  navigation: {
    onCreateContract?: (propertyId: string) => void;
    onNavigateContract?: (contractId: string) => void;
  } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <PropertyDetailPage
        api={{
          ...api,
          listProperties: api.listProperties ?? vi.fn(),
          createProperty: api.createProperty ?? vi.fn(),
          updateProperty: api.updateProperty ?? vi.fn(),
          setPropertyStatus: api.setPropertyStatus ?? vi.fn(),
          deleteProperty: api.deleteProperty ?? vi.fn(),
          listChildren:
            api.listChildren ??
            vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 }),
          searchSpaces:
            api.searchSpaces ??
            vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 }),
          getSpaceSubtreeDepth:
            api.getSpaceSubtreeDepth ?? vi.fn().mockResolvedValue({ relativeDepth: 0 }),
          createSpace: api.createSpace ?? vi.fn(),
          batchCreateSpaces: api.batchCreateSpaces ?? vi.fn(),
          updateSpace: api.updateSpace ?? vi.fn(),
          moveSpace: api.moveSpace ?? vi.fn(),
          setSpaceStatus: api.setSpaceStatus ?? vi.fn(),
          deleteSpace: api.deleteSpace ?? vi.fn(),
          listContracts:
            api.listContracts ??
            vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 10 }),
        }}
        organizationId="org-a"
        permissions={permissions as never}
        propertyId={detail.id}
        onCreateContract={navigation.onCreateContract}
        onNavigateContract={navigation.onNavigateContract}
      />
    </QueryClientProvider>,
  );
}

describe("property space contract connections", () => {
  it("keeps space contract failures retryable and opens a recovered contract detail", async () => {
    const user = userEvent.setup();
    const onNavigateContract = vi.fn();
    let attempts = 0;
    const listContracts = vi.fn(async (query) => {
      if (!query.spaceId) return { items: [], total: 0, page: 1, pageSize: 10 };
      if (attempts++ === 0) throw new ApiError(403, "FORBIDDEN", "internal detail");
      return { ...contractPage, total: 1 };
    });
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(detail),
        listContracts,
        listChildren: vi.fn().mockResolvedValue({
          items: [{ ...building, leaseStatus: "active" }],
          total: 1,
          page: 1,
          pageSize: 50,
        }),
      },
      ["rental_spaces:read", "rental_contracts:read"],
      { onNavigateContract },
    );
    await user.click(await screen.findByRole("button", { name: "查看 A 座 的合同" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const section = screen.getByRole("region", { name: "空间管理" });
    expect(await within(section).findByRole("alert")).toHaveTextContent(
      "你没有查看此空间合同的权限。",
    );
    expect(section).not.toHaveTextContent("internal detail");
    expect(onNavigateContract).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "查看 A 座 的合同" }));
    await waitFor(() => expect(onNavigateContract).toHaveBeenCalledWith(contractPage.items[0]?.id));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the contracted spaces and lease dates beside each property contract", async () => {
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(detail),
        listContracts: vi.fn().mockResolvedValue(contractPage),
      },
      ["rental_contracts:read"],
    );
    const section = await screen.findByRole("region", { name: "当前房产合同" });
    expect(within(section).getByText("101")).toBeInTheDocument();
    expect(within(section).getByText(/2026-08-01/)).toBeInTheDocument();
    expect(within(section).getByText(/2027-07-31/)).toBeInTheDocument();
  });

  it.each([
    "active",
    "expiring_soon",
  ] as const)("从 %s 租赁状态直接跳转当前合同详情", async (leaseStatus) => {
    const user = userEvent.setup();
    const onNavigateContract = vi.fn();
    const listContracts = vi.fn(async (query) =>
      query.spaceId
        ? { ...contractPage, total: 1 }
        : { items: [], total: 0, page: 1, pageSize: 10 },
    );
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(detail),
        listContracts,
        listChildren: vi.fn().mockResolvedValue({
          items: [{ ...building, leaseStatus }],
          total: 1,
          page: 1,
          pageSize: 50,
        }),
      },
      ["rental_spaces:read", "rental_contracts:read"],
      { onNavigateContract },
    );
    const button = await screen.findByRole("button", { name: "查看 A 座 的合同" });
    expect(button).toHaveTextContent(leaseStatus === "active" ? "出租中" : "即将到期");
    expect(screen.queryByRole("columnheader", { name: "当前合同" })).not.toBeInTheDocument();
    await user.click(button);
    await waitFor(() => expect(onNavigateContract).toHaveBeenCalledWith(contractPage.items[0]?.id));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(listContracts).toHaveBeenLastCalledWith({
      propertyId: detail.id,
      spaceId: building.id,
      currentOnly: true,
      page: 1,
      pageSize: 1,
    });
  });

  it.each([
    "empty",
    "network",
  ])("空间当前合同查询为 %s 时保留页面并提示，不跳转", async (result) => {
    const user = userEvent.setup();
    const onNavigateContract = vi.fn();
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(detail),
        listContracts: vi.fn(async (query) => {
          if (query.spaceId && result === "network") throw new Error("private connection detail");
          return { items: [], total: 0, page: 1, pageSize: query.pageSize };
        }),
        listChildren: vi.fn().mockResolvedValue({
          items: [{ ...building, leaseStatus: "active" }],
          total: 1,
          page: 1,
          pageSize: 50,
        }),
      },
      ["rental_spaces:read", "rental_contracts:read"],
      { onNavigateContract },
    );
    await user.click(await screen.findByRole("button", { name: "查看 A 座 的合同" }));
    const section = screen.getByRole("region", { name: "空间管理" });
    expect(
      await within(section).findByRole(result === "empty" ? "status" : "alert"),
    ).toHaveTextContent(result === "empty" ? "此空间暂无当前生效合同" : "打开空间合同失败");
    expect(section).not.toHaveTextContent("private connection detail");
    expect(onNavigateContract).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("移动端空间详情中的租赁状态直接跳转合同，并关闭空间详情", async () => {
    const user = userEvent.setup();
    const onNavigateContract = vi.fn();
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(detail),
        listContracts: vi.fn().mockResolvedValue({ ...contractPage, total: 1 }),
        listChildren: vi.fn().mockResolvedValue({
          items: [{ ...building, leaseStatus: "active" }],
          total: 1,
          page: 1,
          pageSize: 50,
        }),
      },
      ["rental_spaces:read", "rental_contracts:read"],
      { onNavigateContract },
    );
    await user.click(await screen.findByRole("button", { name: "详情" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "查看 A 座 的合同" }),
    );
    await waitFor(() => expect(onNavigateContract).toHaveBeenCalledWith(contractPage.items[0]?.id));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("筛选结果中的租赁状态加载合同后直接跳转，查询期间显示进度", async () => {
    const user = userEvent.setup();
    const onNavigateContract = vi.fn();
    let resolveContract: (page: RentalContractPage) => void = () => {};
    const contractResult = new Promise<RentalContractPage>((resolve) => {
      resolveContract = resolve;
    });
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(detail),
        listContracts: vi.fn((query) =>
          query.spaceId
            ? contractResult
            : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 10 }),
        ),
        searchSpaces: vi.fn().mockResolvedValue({
          items: [
            {
              ...building,
              leaseStatus: "active",
              path: [{ id: building.id, name: building.name }],
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      },
      ["rental_spaces:read", "rental_contracts:read"],
      { onNavigateContract },
    );
    const section = await screen.findByRole("region", { name: "空间管理" });
    await user.click(within(section).getByRole("combobox", { name: "空间租赁状态" }));
    await user.click(await screen.findByRole("option", { name: "出租中" }));
    await user.click(within(section).getByRole("button", { name: "查询" }));
    await user.click(await within(section).findByRole("button", { name: "查看 A 座 的合同" }));
    expect(await within(section).findByRole("status")).toHaveTextContent("正在打开空间合同");
    expect(onNavigateContract).not.toHaveBeenCalled();
    await act(async () => resolveContract({ ...contractPage, total: 1 }));
    await waitFor(() => expect(onNavigateContract).toHaveBeenCalledWith(contractPage.items[0]?.id));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("combines property-scoped contract keyword and status filters and resets pagination", async () => {
    const user = userEvent.setup();
    const listContracts = vi.fn(async (query) => ({
      ...contractPage,
      page: query.page,
      pageSize: query.pageSize,
    }));
    renderPage({ getProperty: vi.fn().mockResolvedValue(detail), listContracts }, [
      "rental_contracts:read",
    ]);
    await screen.findByText("HT-001");
    await user.click(screen.getByRole("button", { name: "下一页" }));
    const section = screen.getByRole("region", { name: "当前房产合同" });
    await user.type(within(section).getByLabelText("合同号、空间名称或承租人"), "  101  ");
    await user.click(within(section).getByRole("combobox", { name: "合同状态" }));
    await user.click(await screen.findByRole("option", { name: "进行中" }));
    await user.click(within(section).getByRole("button", { name: "查询" }));
    await waitFor(() =>
      expect(listContracts).toHaveBeenLastCalledWith({
        propertyId: detail.id,
        keyword: "101",
        status: "active",
        page: 1,
        pageSize: 10,
      }),
    );
    expect(within(section).getByRole("button", { name: "租期范围" })).toBeInTheDocument();
  });

  it("queries all spaces with combined effective and lease filters, including collapsed descendants", async () => {
    const user = userEvent.setup();
    const target = {
      ...inactiveRoom,
      isEffectivelyActive: true,
      leaseStatus: "active",
      path: [
        { id: building.id, name: building.name },
        { id: inactiveRoom.id, name: inactiveRoom.name },
      ],
    };
    const searchSpaces = vi
      .fn()
      .mockResolvedValue({ items: [target], total: 1, page: 1, pageSize: 20 });
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(detail),
        searchSpaces,
        listChildren: vi
          .fn()
          .mockResolvedValue({ items: [building], total: 1, page: 1, pageSize: 50 }),
      },
      ["rental_spaces:read", "rental_contracts:read"],
    );
    await screen.findByText("A 座");
    await user.click(screen.getByRole("combobox", { name: "空间有效状态" }));
    await user.click(await screen.findByRole("option", { name: /^有效$/ }));
    await user.click(screen.getByRole("combobox", { name: "空间租赁状态" }));
    await user.click(await screen.findByRole("option", { name: "出租中" }));
    expect(searchSpaces).not.toHaveBeenCalled();
    await user.click(
      within(screen.getByRole("region", { name: "空间管理" })).getByRole("button", {
        name: "查询",
      }),
    );
    await waitFor(() =>
      expect(searchSpaces).toHaveBeenLastCalledWith({
        propertyId: detail.id,
        keyword: "",
        isEffectivelyActive: true,
        leaseStatus: "active",
        page: 1,
        pageSize: 20,
      }),
    );
    expect(await screen.findByRole("row", { name: /101/ })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /楼栋/ })).not.toBeInTheDocument();
  });

  it("仅在应用空间筛选时查询，清空后恢复空间树", async () => {
    const user = userEvent.setup();
    const searchSpaces = vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
    renderPage({
      getProperty: vi.fn().mockResolvedValue(detail),
      searchSpaces,
      listChildren: vi
        .fn()
        .mockResolvedValue({ items: [building], total: 1, page: 1, pageSize: 50 }),
    });
    await screen.findByText("A 座");
    const section = screen.getByRole("region", { name: "空间管理" });
    await user.type(within(section).getByLabelText("搜索空间"), " 401 ");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });
    expect(searchSpaces).not.toHaveBeenCalled();
    await user.click(within(section).getByRole("button", { name: "查询" }));
    await waitFor(() =>
      expect(searchSpaces).toHaveBeenLastCalledWith({
        propertyId: detail.id,
        keyword: "401",
        page: 1,
        pageSize: 20,
      }),
    );
    await user.click(within(section).getByRole("button", { name: /^重置$/ }));
    expect(within(section).getByLabelText("搜索空间")).toHaveValue("");
    expect(await within(section).findByRole("row", { name: /A 座/ })).toBeInTheDocument();
  });

  it("does not expose space contract controls without contract read permission", async () => {
    const listContracts = vi.fn();
    renderPage({
      getProperty: vi.fn().mockResolvedValue(detail),
      listContracts,
      listChildren: vi.fn().mockResolvedValue({
        items: [{ ...building, leaseStatus: "active" }],
        total: 1,
        page: 1,
        pageSize: 50,
      }),
    });
    await screen.findByText("A 座");
    expect(screen.queryByRole("button", { name: "查看 A 座 的合同" })).not.toBeInTheDocument();
    expect(listContracts).not.toHaveBeenCalled();
  });
});

describe("PropertyDetailPage", () => {
  it("does not request or display spaces without the space read permission, even after searching", async () => {
    const user = userEvent.setup();
    const listChildren = vi.fn().mockResolvedValue({
      items: [building],
      total: 1,
      page: 1,
      pageSize: 50,
    });
    const searchSpaces = vi.fn().mockResolvedValue({
      items: [{ ...building, path: [{ id: building.id, name: building.name }] }],
      total: 1,
      page: 1,
      pageSize: 20,
    });
    renderPage({ getProperty: vi.fn().mockResolvedValue(detail), listChildren, searchSpaces }, [
      "rental_spaces:update",
    ]);

    expect(await screen.findByRole("heading", { name: detail.name })).toBeInTheDocument();
    expect(screen.getByText("你没有查看空间的权限。")).toBeInTheDocument();
    await user.type(screen.getByLabelText("搜索空间"), "A 座");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });

    expect(listChildren).not.toHaveBeenCalled();
    expect(searchSpaces).not.toHaveBeenCalled();
    expect(screen.queryByText("A 座")).not.toBeInTheDocument();
  });

  it("shows server contract counts and a property-scoped paged contract section", async () => {
    const user = userEvent.setup();
    const countedDetail = {
      ...detail,
      activeContractCount: 3,
      upcomingContractCount: 2,
      expiringSoonContractCount: 1,
    };
    const listContracts = vi.fn().mockResolvedValue(contractPage);
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(countedDetail),
        listContracts,
      },
      ["rental_contracts:read"],
    );
    expect((await screen.findByText("生效中合同")).parentElement).toHaveTextContent("3");
    expect(screen.getByText("即将生效合同").parentElement).toHaveTextContent("2");
    expect(screen.getByText("即将到期合同").parentElement).toHaveTextContent("1");
    expect(screen.getByText("HT-001")).toBeInTheDocument();
    expect(listContracts).toHaveBeenCalledWith({ propertyId: detail.id, page: 1, pageSize: 10 });
    expect(screen.getByRole("button", { name: "上一页" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "下一页" }));
    await waitFor(() =>
      expect(listContracts).toHaveBeenLastCalledWith({
        propertyId: detail.id,
        page: 2,
        pageSize: 10,
      }),
    );
  });

  it.each<Partial<RentalSpaceNode>>([
    { leaseStatus: "active" },
    { leaseStatus: "expiring_soon" },
    { leaseStatus: "upcoming" },
    { hasUpcomingContract: true },
    { leaseBlockedReason: "ancestor_contract" },
    { leaseBlockedReason: "descendant_contract" },
  ])("blocks deletion for unfinished contract state %j", async (leaseState) => {
    const user = userEvent.setup();
    const deleteSpace = vi.fn();
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(detail),
        listChildren: vi.fn().mockResolvedValue({
          items: [{ ...building, hasChildren: false, ...leaseState }],
          total: 1,
          page: 1,
          pageSize: 50,
        }),
        deleteSpace,
      },
      ["rental_spaces:read", "rental_spaces:delete"],
    );

    const button = await screen.findByRole("button", { name: "删除 A 座" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAccessibleDescription(/暂不能进行此操作/);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    act(() => button.focus());
    expect(button).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("暂不能进行此操作");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    await user.click(button);
    await user.keyboard("{Enter} ");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(deleteSpace).not.toHaveBeenCalled();
  });

  it("keeps own lease, upcoming, and blocking states distinct and explains disabled actions", async () => {
    const user = userEvent.setup();
    const restricted = {
      ...building,
      isRentable: true,
      leaseStatus: "active" as const,
      hasUpcomingContract: true,
      leaseBlockedReason: "ancestor_contract" as const,
    };
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue({ ...detail, isActive: true }),
        listChildren: vi.fn().mockResolvedValue({
          items: [restricted],
          total: 1,
          page: 1,
          pageSize: 50,
        }),
        searchSpaces: vi.fn(),
      },
      ["rental_spaces:read", "rental_spaces:create", "rental_spaces:update"],
    );
    await screen.findByText("A 座");
    expect(screen.getByRole("columnheader", { name: "有效状态" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "租赁状态" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "出租属性" })).toBeInTheDocument();
    const activeCell = screen.getByText("有效").closest("td");
    const leaseCell = screen.getByText("出租中").closest("td");
    expect(activeCell).not.toBe(leaseCell);
    expect(activeCell).not.toHaveTextContent("出租中");
    expect(leaseCell).toHaveTextContent("即将有合同");
    expect(screen.getByText("允许出租")).toBeInTheDocument();
    expect(screen.getByText("即将有合同")).toBeInTheDocument();
    expect(screen.queryByText("上级已有合同")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "停用 A 座" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("button", { name: "移动 A 座" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("button", { name: "在 A 座 下新增" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("button", { name: "在 A 座 下批量新增" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.queryByRole("button", { name: "启用 A 座" })).not.toBeInTheDocument();
    for (const name of ["停用 A 座", "移动 A 座", "在 A 座 下新增", "在 A 座 下批量新增"]) {
      await user.hover(screen.getByRole("button", { name }));
      expect(await screen.findByRole("tooltip")).toHaveTextContent(
        "上级空间已有合同，暂不能进行此操作。",
      );
      await user.unhover(screen.getByRole("button", { name }));
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
    }
    await user.click(screen.getByRole("button", { name: "详情" }));
    expect(screen.getByText("租赁状态：").parentElement).toHaveTextContent("租赁状态：出租中");
    expect(within(screen.getByRole("dialog")).getByText("出租属性：允许出租")).toBeInTheDocument();
    expect(screen.getByText("有即将生效合同")).toBeInTheDocument();
    expect(screen.queryByText("阻塞原因：上级空间已有合同")).not.toBeInTheDocument();
  });

  it("keeps contract section failures local, retryable, and empty without hiding property details", async () => {
    const user = userEvent.setup();
    const listContracts = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 10 });
    renderPage({ getProperty: vi.fn().mockResolvedValue(detail), listContracts }, [
      "rental_contracts:read",
    ]);
    expect(await screen.findByRole("alert")).toHaveTextContent("加载房产合同失败");
    expect(screen.getByRole("heading", { name: detail.name })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("当前房产没有合同。")).toBeInTheDocument();
    expect(listContracts).toHaveBeenCalledTimes(2);
  });

  it("renders the property contract section's forbidden response as a safe retryable error", async () => {
    const user = userEvent.setup();
    const listContracts = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(403, "FORBIDDEN", "forbidden"))
      .mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 10 });
    renderPage(
      { getProperty: vi.fn().mockResolvedValue({ ...detail, isActive: true }), listContracts },
      ["rental_contracts:read"],
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("你没有查看当前房产合同的权限。");
    expect(screen.getByRole("alert")).not.toHaveTextContent("forbidden");
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("当前房产没有合同。")).toBeInTheDocument();
    expect(listContracts).toHaveBeenCalledTimes(2);
  });

  it("shows create and detail contract navigation callbacks", async () => {
    const user = userEvent.setup();
    const onCreateContract = vi.fn();
    const onNavigateContract = vi.fn();
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue({ ...detail, isActive: true }),
        listContracts: vi.fn().mockResolvedValue(contractPage),
      },
      ["rental_contracts:create", "rental_contracts:read", "rental_contracts:update"],
      { onCreateContract, onNavigateContract },
    );
    await screen.findByText("HT-001");
    await user.click(screen.getByRole("button", { name: "为此房产新建合同" }));
    expect(onCreateContract).toHaveBeenCalledWith(detail.id);
    await user.click(screen.getByRole("link", { name: /HT-001/ }));
    expect(onNavigateContract).toHaveBeenCalledWith(contractPage.items[0]?.id);
  });

  it("hides the contract creation entry for an inactive property or missing contract permission", async () => {
    const allPermissions = [
      "rental_contracts:create",
      "rental_contracts:read",
      "rental_contracts:update",
    ];
    const inactive = renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(detail),
        listContracts: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 10 }),
      },
      allPermissions,
    );
    await screen.findByRole("heading", { name: detail.name });
    expect(screen.queryByRole("button", { name: "为此房产新建合同" })).not.toBeInTheDocument();
    inactive.unmount();

    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue({ ...detail, isActive: true }),
        listContracts: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 10 }),
      },
      ["rental_contracts:create", "rental_contracts:read"],
    );
    await screen.findByRole("heading", { name: detail.name });
    expect(screen.queryByRole("button", { name: "为此房产新建合同" })).not.toBeInTheDocument();
  });

  it("does not disable enabling a space because of a contract restriction", async () => {
    const restrictedInactive = {
      ...building,
      isActive: false,
      leaseStatus: "active" as const,
      leaseBlockedReason: "descendant_contract" as const,
    };
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue({ ...detail, isActive: true }),
        listChildren: vi.fn().mockResolvedValue({
          items: [restrictedInactive],
          total: 1,
          page: 1,
          pageSize: 50,
        }),
        searchSpaces: vi.fn(),
      },
      ["rental_spaces:read", "rental_spaces:update"],
    );
    await screen.findByText("A 座");
    expect(screen.getByRole("button", { name: "启用 A 座" })).toBeEnabled();
  });

  it("exposes the same mobile lease details to read-only users", async () => {
    const user = userEvent.setup();
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue({ ...detail, isActive: true }),
        listChildren: vi.fn().mockResolvedValue({
          items: [
            {
              ...building,
              leaseStatus: "expiring_soon" as const,
              hasUpcomingContract: true,
              leaseBlockedReason: "descendant_contract" as const,
            },
          ],
          total: 1,
          page: 1,
          pageSize: 50,
        }),
        searchSpaces: vi.fn(),
      },
      ["rental_spaces:read"],
    );
    await screen.findByText("A 座");
    await user.click(screen.getByRole("button", { name: "详情" }));
    expect(screen.getByText("租赁状态：").parentElement).toHaveTextContent("租赁状态：即将到期");
    expect(screen.getByText("有即将生效合同")).toBeInTheDocument();
    expect(screen.queryByText("阻塞原因：下级空间已有合同")).not.toBeInTheDocument();
  });

  it("shows loading and an independently useful property header", async () => {
    let resolve: ((value: RentalPropertyDetail) => void) | undefined;
    renderPage({
      getProperty: vi.fn(
        () =>
          new Promise<RentalPropertyDetail>((done) => {
            resolve = done;
          }),
      ),
    });
    expect(screen.getByText("正在加载房产详情...")).toBeInTheDocument();
    resolve?.(detail);
    expect(await screen.findByRole("heading", { name: "阳光公寓" })).toBeInTheDocument();
    expect(screen.getByText("停用")).toBeInTheDocument();
    expect(screen.getByText(/广东省 深圳市 南山区 科技园路 88 号/)).toBeInTheDocument();
  });

  it("distinguishes missing and failed property detail responses", async () => {
    renderPage({
      getProperty: vi.fn().mockRejectedValue(new ApiError(404, "NOT_FOUND", "missing")),
    });
    expect(await screen.findByText("房产不存在或已被删除。")).toBeInTheDocument();
    renderPage({ getProperty: vi.fn().mockRejectedValue(new Error("offline")) });
    expect(await screen.findByRole("alert")).toHaveTextContent("加载房产详情失败");
  });

  it("loads only the root page initially, lazily expands a branch, and retries a failed child page", async () => {
    const user = userEvent.setup();
    const listChildren = vi
      .fn()
      .mockResolvedValueOnce({ items: [building], total: 1, page: 1, pageSize: 50 })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ items: [inactiveRoom], total: 1, page: 1, pageSize: 50 });
    renderPage({
      getProperty: vi.fn().mockResolvedValue(detail),
      listChildren,
      searchSpaces: vi.fn(),
    });

    expect(await screen.findByText("A 座")).toBeInTheDocument();
    expect(listChildren).toHaveBeenCalledWith({
      propertyId: detail.id,
      parentId: null,
      page: 1,
      pageSize: 50,
    });
    await user.click(screen.getByRole("button", { name: "展开 A 座" }));
    expect(await screen.findByText("加载子空间失败")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重试加载 A 座 的子空间" }));
    expect(await screen.findByText("101")).toBeInTheDocument();
    expect(screen.getByText("因上级停用而不可用")).toBeInTheDocument();
    expect(screen.getByText("允许出租")).toBeInTheDocument();
  });

  it("uses only the searched branch to expand ancestors and focuses the target row", async () => {
    const user = userEvent.setup();
    const branchB = { ...building, id: "building-b", name: "B 座" };
    const target = { ...inactiveRoom, id: "room-b-101", parentId: "building-b", name: "B-101" };
    const listChildren = vi
      .fn()
      .mockImplementation(({ parentId }: { parentId?: string | null }) => {
        if (parentId === null)
          return Promise.resolve({ items: [building, branchB], total: 2, page: 1, pageSize: 50 });
        if (parentId === "building-b")
          return Promise.resolve({ items: [target], total: 1, page: 1, pageSize: 50 });
        return Promise.resolve({ items: [], total: 0, page: 1, pageSize: 50 });
      });
    renderPage({
      getProperty: vi.fn().mockResolvedValue(detail),
      listChildren,
      searchSpaces: vi.fn().mockResolvedValue({
        items: [
          {
            ...target,
            path: [
              { id: "building-b", name: "B 座" },
              { id: "room-b-101", name: "B-101" },
            ],
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      }),
    });

    await screen.findByText("A 座");
    await user.type(screen.getByLabelText("搜索空间"), "B-101");
    await user.click(
      within(screen.getByRole("region", { name: "空间管理" })).getByRole("button", {
        name: "查询",
      }),
    );
    expect(await screen.findByRole("button", { name: /B-101/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /B-101/ }));
    await waitFor(() => expect(screen.getByRole("row", { name: /B-101/ })).toHaveFocus());
    expect(listChildren).toHaveBeenCalledWith({
      propertyId: detail.id,
      parentId: "building-b",
      page: 1,
      pageSize: 50,
    });
    expect(listChildren).not.toHaveBeenCalledWith({
      propertyId: detail.id,
      parentId: "building-a",
      page: 1,
      pageSize: 50,
    });
    expect(screen.getByRole("status")).toHaveTextContent("已定位到 B-101");
  });

  it("loads more root siblings without expanding any branch", async () => {
    const user = userEvent.setup();
    const buildingB = { ...building, id: "building-b", name: "B 座" };
    const listChildren = vi
      .fn()
      .mockResolvedValueOnce({ items: [building], total: 2, page: 1, pageSize: 50 })
      .mockResolvedValueOnce({ items: [buildingB], total: 2, page: 2, pageSize: 50 });
    renderPage({
      getProperty: vi.fn().mockResolvedValue(detail),
      listChildren,
      searchSpaces: vi.fn(),
    });

    expect(await screen.findByText("A 座")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "加载更多根空间" }));
    expect(await screen.findByText("B 座")).toBeInTheDocument();
    expect(listChildren).toHaveBeenCalledWith({
      propertyId: detail.id,
      parentId: null,
      page: 2,
      pageSize: 50,
    });
  });

  it("retains search results and retries the same page after loading more fails", async () => {
    const user = userEvent.setup();
    const secondResult = { ...inactiveRoom, id: "room-102", name: "102" };
    const searchSpaces = vi
      .fn()
      .mockResolvedValueOnce({
        items: [{ ...inactiveRoom, path: [{ id: inactiveRoom.id, name: inactiveRoom.name }] }],
        total: 2,
        page: 1,
        pageSize: 20,
      })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({
        items: [{ ...secondResult, path: [{ id: secondResult.id, name: secondResult.name }] }],
        total: 2,
        page: 2,
        pageSize: 20,
      });
    renderPage({
      getProperty: vi.fn().mockResolvedValue(detail),
      listChildren: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 }),
      searchSpaces,
    });

    await screen.findByRole("heading", { name: "阳光公寓" });
    await user.type(screen.getByLabelText("搜索空间"), "1");
    await user.click(
      within(screen.getByRole("region", { name: "空间管理" })).getByRole("button", {
        name: "查询",
      }),
    );
    expect(await screen.findByRole("button", { name: /101/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("加载更多搜索结果失败");
    expect(screen.getByRole("button", { name: /101/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重试加载更多搜索结果" }));
    expect(await screen.findByRole("button", { name: /102/ })).toBeInTheDocument();
    expect(searchSpaces).toHaveBeenLastCalledWith({
      propertyId: detail.id,
      keyword: "1",
      page: 2,
      pageSize: 20,
    });
  });

  it("keeps root load failures recoverable before rendering the tree", async () => {
    const user = userEvent.setup();
    const listChildren = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ items: [building], total: 1, page: 1, pageSize: 50 });
    renderPage({
      getProperty: vi.fn().mockResolvedValue(detail),
      listChildren,
      searchSpaces: vi.fn(),
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("加载空间失败");
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("A 座")).toBeInTheDocument();
  });

  it("pages through only the required root branch before locating a search target", async () => {
    const user = userEvent.setup();
    const buildingB = { ...building, id: "building-b", name: "B 座" };
    const target = { ...inactiveRoom, id: "room-b-101", parentId: "building-b", name: "B-101" };
    const listChildren = vi
      .fn()
      .mockImplementation(({ parentId, page }: { parentId?: string | null; page: number }) => {
        if (parentId === null && page === 1)
          return Promise.resolve({ items: [building], total: 2, page: 1, pageSize: 50 });
        if (parentId === null && page === 2)
          return Promise.resolve({ items: [buildingB], total: 2, page: 2, pageSize: 50 });
        if (parentId === "building-b")
          return Promise.resolve({ items: [target], total: 1, page: 1, pageSize: 50 });
        return Promise.resolve({ items: [], total: 0, page: 1, pageSize: 50 });
      });
    renderPage({
      getProperty: vi.fn().mockResolvedValue(detail),
      listChildren,
      searchSpaces: vi.fn().mockResolvedValue({
        items: [
          {
            ...target,
            path: [
              { id: "building-b", name: "B 座" },
              { id: target.id, name: target.name },
            ],
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      }),
    });

    await screen.findByText("A 座");
    await user.type(screen.getByLabelText("搜索空间"), "B-101");
    await user.click(
      within(screen.getByRole("region", { name: "空间管理" })).getByRole("button", {
        name: "查询",
      }),
    );
    await user.click(await screen.findByRole("button", { name: /B-101/ }));
    await waitFor(() => expect(screen.getByRole("row", { name: /B-101/ })).toHaveFocus());
    expect(listChildren).toHaveBeenCalledWith({
      propertyId: detail.id,
      parentId: null,
      page: 2,
      pageSize: 50,
    });
    expect(listChildren).not.toHaveBeenCalledWith({
      propertyId: detail.id,
      parentId: "building-a",
      page: 1,
      pageSize: 50,
    });
  });

  it("stops failed ancestor pagination, announces the failure, and retries only when requested", async () => {
    const user = userEvent.setup();
    const buildingB = { ...building, id: "building-b", name: "B 座" };
    const target = { ...inactiveRoom, id: "room-b-101", parentId: "building-b", name: "B-101" };
    const listChildren = vi
      .fn()
      .mockResolvedValueOnce({ items: [building], total: 2, page: 1, pageSize: 50 })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ items: [buildingB], total: 2, page: 2, pageSize: 50 })
      .mockResolvedValueOnce({ items: [target], total: 1, page: 1, pageSize: 50 });
    renderPage({
      getProperty: vi.fn().mockResolvedValue(detail),
      listChildren,
      searchSpaces: vi.fn().mockResolvedValue({
        items: [
          {
            ...target,
            path: [
              { id: "building-b", name: "B 座" },
              { id: target.id, name: target.name },
            ],
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      }),
    });

    await screen.findByText("A 座");
    await user.type(screen.getByLabelText("搜索空间"), "B-101");
    await user.click(
      within(screen.getByRole("region", { name: "空间管理" })).getByRole("button", {
        name: "查询",
      }),
    );
    await user.click(await screen.findByRole("button", { name: /B-101/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("定位空间失败");
    expect(listChildren).not.toHaveBeenCalledWith({
      propertyId: detail.id,
      parentId: "building-b",
      page: 1,
      pageSize: 50,
    });
    await user.click(screen.getByRole("button", { name: "重试定位 B-101" }));
    await waitFor(() => expect(screen.getByRole("row", { name: /B-101/ })).toHaveFocus());
  });

  it("announces in-progress search positioning before the target page resolves", async () => {
    const user = userEvent.setup();
    const target = { ...inactiveRoom, id: "room-b-101", parentId: "building-b", name: "B-101" };
    let resolveTarget:
      | ((value: {
          items: (typeof target)[];
          total: number;
          page: number;
          pageSize: number;
        }) => void)
      | undefined;
    const listChildren = vi
      .fn()
      .mockImplementation(({ parentId }: { parentId?: string | null }) => {
        if (parentId === null)
          return Promise.resolve({
            items: [{ ...building, id: "building-b", name: "B 座" }],
            total: 1,
            page: 1,
            pageSize: 50,
          });
        return new Promise((resolve) => {
          resolveTarget = resolve;
        });
      });
    renderPage({
      getProperty: vi.fn().mockResolvedValue(detail),
      listChildren,
      searchSpaces: vi.fn().mockResolvedValue({
        items: [
          {
            ...target,
            path: [
              { id: "building-b", name: "B 座" },
              { id: target.id, name: target.name },
            ],
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      }),
    });

    await screen.findByText("B 座");
    await user.type(screen.getByLabelText("搜索空间"), "B-101");
    await user.click(
      within(screen.getByRole("region", { name: "空间管理" })).getByRole("button", {
        name: "查询",
      }),
    );
    await user.click(await screen.findByRole("button", { name: /B-101/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("正在定位空间 B-101");
    resolveTarget?.({ items: [target], total: 1, page: 1, pageSize: 50 });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("已定位到 B-101"));
  });

  it("hides all write actions without permission and blocks create and batch actions for an inactive property", async () => {
    const api = {
      getProperty: vi.fn().mockResolvedValue(detail),
      listChildren: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 }),
      searchSpaces: vi.fn(),
    };
    const first = renderPage(api);
    await screen.findByRole("heading", { name: "阳光公寓" });
    expect(screen.queryByRole("button", { name: "新增空间" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "批量新增" })).not.toBeInTheDocument();
    first.unmount();
    renderPage(api, ["rental_spaces:create"]);
    await screen.findByRole("heading", { name: "阳光公寓" });
    expect(screen.queryByRole("button", { name: "新增空间" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "批量新增" })).not.toBeInTheDocument();
  });

  it("keeps the narrow-screen details sheet available to read-only users", async () => {
    const user = userEvent.setup();
    renderPage({
      getProperty: vi.fn().mockResolvedValue(detail),
      listChildren: vi
        .fn()
        .mockResolvedValue({ items: [building], total: 1, page: 1, pageSize: 50 }),
      searchSpaces: vi.fn(),
    });
    await screen.findByText("A 座");
    await user.click(screen.getByRole("button", { name: "详情" }));
    expect(screen.getByText("类型：楼栋")).toBeInTheDocument();
    expect(screen.getByText("状态：自身启用")).toBeInTheDocument();
    expect(screen.getByText("不允许出租")).toBeInTheDocument();
    expect(
      within(screen.getByRole("dialog")).getByText("出租属性：不允许出租"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "编辑 A 座" })).not.toBeInTheDocument();
  });

  it("keeps first-stage space forms free of rent fields and preserves batch text after atomic failure", async () => {
    const user = userEvent.setup();
    const activeDetail = { ...detail, isActive: true };
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(activeDetail),
        listChildren: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 }),
        searchSpaces: vi.fn(),
        batchCreateSpaces: vi.fn().mockRejectedValue(new Error("conflict")),
      },
      ["rental_spaces:read", "rental_spaces:create"],
    );
    await user.click(await screen.findByRole("button", { name: "新增空间" }));
    expect(screen.queryByLabelText("面积")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("租金")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("押金")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("计费周期")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "取消" }));
    await user.click(screen.getByRole("button", { name: "批量新增" }));
    const lines = screen.getByRole("textbox", { name: "空间列表" });
    await user.type(lines, "101,一号房\n102,一号房");
    expect(screen.getByText("第 2 行：名称与第 1 行重复")).toBeInTheDocument();
    await user.clear(lines);
    await user.type(lines, "101,一号房");
    await user.click(screen.getByRole("button", { name: "原子创建 1 个空间" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("批量创建失败，未创建任何空间");
    expect(screen.getByRole("textbox", { name: "空间列表" })).toHaveValue("101,一号房");
  });

  it("confirms deletion and explains a 409 conflict without removing the space", async () => {
    const user = userEvent.setup();
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(detail),
        listChildren: vi
          .fn()
          .mockResolvedValue({ items: [building], total: 1, page: 1, pageSize: 50 }),
        searchSpaces: vi.fn(),
        deleteSpace: vi.fn().mockRejectedValue(new ApiError(409, "CONFLICT", "linked")),
      },
      ["rental_spaces:read", "rental_spaces:delete"],
    );
    expect(await screen.findByText("A 座")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "删除 A 座" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "删除前请确保该空间没有子空间或租赁关联",
    );
    await user.click(screen.getByRole("button", { name: "确认删除" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "该空间仍有子空间或租赁关联，请先处理关联后再删除。",
    );
    expect(screen.getByText("A 座")).toBeInTheDocument();
  });

  it("replaces loaded tree branches after a successful delete without collapsing unrelated branches", async () => {
    const user = userEvent.setup();
    const activeDetail = { ...detail, isActive: true };
    const other = { ...building, id: "building-b", name: "B 座" };
    const otherRoom = {
      ...inactiveRoom,
      id: "room-b",
      parentId: other.id,
      name: "B-101",
      isEffectivelyActive: true,
    };
    let rootItems = [building, other];
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(activeDetail),
        listChildren: vi.fn().mockImplementation(({ parentId }: { parentId: string | null }) =>
          Promise.resolve({
            items: parentId === null ? rootItems : parentId === other.id ? [otherRoom] : [],
            total: parentId === null ? rootItems.length : parentId === other.id ? 1 : 0,
            page: 1,
            pageSize: 50,
          }),
        ),
        searchSpaces: vi.fn(),
        deleteSpace: vi.fn().mockImplementation(async () => {
          rootItems = [other];
        }),
      },
      ["rental_spaces:read", "rental_spaces:delete"],
    );
    await screen.findByText("A 座");
    await user.click(screen.getByRole("button", { name: "展开 B 座" }));
    await screen.findByText("B-101");
    await user.click(screen.getByRole("button", { name: "删除 A 座" }));
    await user.click(screen.getByRole("button", { name: "确认删除" }));
    await waitFor(() => expect(screen.queryByText("A 座")).not.toBeInTheDocument());
    expect(screen.getByText("B 座")).toBeInTheDocument();
    expect(screen.getByText("B-101")).toBeInTheDocument();
  });

  it("refreshes the current root branch after a successful create", async () => {
    const user = userEvent.setup();
    const activeDetail = { ...detail, isActive: true };
    const created = { ...building, id: "building-new", name: "新楼栋", hasChildren: false };
    let rootItems = [building];
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(activeDetail),
        listChildren: vi.fn().mockImplementation(({ parentId }: { parentId: string | null }) =>
          Promise.resolve({
            items: parentId === null ? rootItems : [],
            total: parentId === null ? rootItems.length : 0,
            page: 1,
            pageSize: 50,
          }),
        ),
        searchSpaces: vi.fn(),
        createSpace: vi.fn().mockImplementation(async () => {
          rootItems = [building, created];
          return { id: created.id };
        }),
      },
      ["rental_spaces:read", "rental_spaces:create"],
    );
    await user.click(await screen.findByRole("button", { name: "新增空间" }));
    await user.type(screen.getByRole("textbox", { name: "名称" }), created.name);
    await user.click(screen.getByRole("button", { name: "创建空间" }));
    expect(await screen.findByText(created.name)).toBeInTheDocument();
  });

  it("keeps a successful create successful when the follow-up tree refresh fails", async () => {
    const user = userEvent.setup();
    const activeDetail = { ...detail, isActive: true };
    let calls = 0;
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(activeDetail),
        listChildren: vi.fn().mockImplementation(() => {
          calls += 1;
          return calls === 1
            ? Promise.resolve({ items: [building], total: 1, page: 1, pageSize: 50 })
            : Promise.reject(new Error("refresh unavailable"));
        }),
        searchSpaces: vi.fn(),
        createSpace: vi.fn().mockResolvedValue({ id: "created" }),
      },
      ["rental_spaces:read", "rental_spaces:create"],
    );
    await user.click(await screen.findByRole("button", { name: "新增空间" }));
    await user.type(screen.getByRole("textbox", { name: "名称" }), "新空间");
    await user.click(screen.getByRole("button", { name: "创建空间" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(
      screen
        .getAllByRole("alert")
        .some((alert) => alert.textContent?.includes("创建已成功，但树刷新失败")),
    ).toBe(true);
  });

  it("requires explicit confirmation before changing status and explains the descendant impact", async () => {
    const user = userEvent.setup();
    const activeDetail = { ...detail, isActive: true };
    const setSpaceStatus = vi.fn().mockResolvedValue({ id: building.id });
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(activeDetail),
        listChildren: vi
          .fn()
          .mockResolvedValue({ items: [building], total: 1, page: 1, pageSize: 50 }),
        searchSpaces: vi.fn(),
        setSpaceStatus,
      },
      ["rental_spaces:read", "rental_spaces:update"],
    );
    await screen.findByText("A 座");
    await user.click(screen.getByRole("button", { name: "停用 A 座" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("已启用后代会因上级停用而暂时不可用");
    expect(setSpaceStatus).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "确认停用" }));
    await waitFor(() => expect(setSpaceStatus).toHaveBeenCalledWith(building.id, false));
  });

  it("opens move targets from only the root page and loads more roots on request", async () => {
    const user = userEvent.setup();
    const activeDetail = { ...detail, isActive: true };
    const source = { ...inactiveRoom, isEffectivelyActive: true };
    const targetBranch = { ...building, id: "building-b", name: "B 座" };
    const nestedTarget = {
      ...source,
      id: "unit-b",
      parentId: "building-b",
      name: "B 单元",
      type: "unit" as const,
    };
    const rootPageOne = [
      building,
      targetBranch,
      ...Array.from({ length: 48 }, (_, index) => ({
        ...building,
        id: `root-${index}`,
        name: `根 ${index}`,
        hasChildren: false,
      })),
    ];
    const listChildren = vi
      .fn()
      .mockImplementation(({ parentId, page }: { parentId: string | null; page: number }) => {
        if (parentId === null)
          return Promise.resolve({
            items: page === 1 ? rootPageOne : [{ ...building, id: "root-51", name: "第 51 个" }],
            total: 51,
            page,
            pageSize: 50,
          });
        if (parentId === building.id)
          return Promise.resolve({ items: [source], total: 1, page, pageSize: 50 });
        if (parentId === targetBranch.id)
          return Promise.resolve({ items: [nestedTarget], total: 1, page, pageSize: 50 });
        return Promise.resolve({ items: [], total: 0, page, pageSize: 50 });
      });
    renderPage(
      { getProperty: vi.fn().mockResolvedValue(activeDetail), listChildren, searchSpaces: vi.fn() },
      ["rental_spaces:read", "rental_spaces:update"],
    );
    await screen.findByText("A 座");
    await user.click(screen.getByRole("button", { name: "展开 A 座" }));
    await screen.findByText("101");
    await user.click(screen.getByRole("button", { name: "移动 101" }));
    expect(await screen.findByRole("button", { name: "加载更多可移动根空间" })).toBeInTheDocument();
    expect(listChildren).not.toHaveBeenCalledWith({
      propertyId: detail.id,
      parentId: targetBranch.id,
      page: 1,
      pageSize: 50,
    });
    await user.click(screen.getByRole("button", { name: "加载更多可移动根空间" }));
    expect(listChildren).toHaveBeenLastCalledWith({
      propertyId: detail.id,
      parentId: null,
      page: 2,
      pageSize: 50,
    });
    expect(await screen.findByRole("button", { name: "选择 第 51 个" })).toBeInTheDocument();
    expect(listChildren).toHaveBeenCalledWith({
      propertyId: detail.id,
      parentId: null,
      page: 2,
      pageSize: 50,
    });
  });

  it("loads only the expanded move candidate branch and requires a nested source to select a target", async () => {
    const user = userEvent.setup();
    const activeDetail = { ...detail, isActive: true };
    const source = { ...inactiveRoom, isEffectivelyActive: true };
    const targetBranch = { ...building, id: "building-b", name: "B 座" };
    const nestedTarget = {
      ...source,
      id: "unit-b",
      parentId: targetBranch.id,
      name: "B 单元",
      type: "unit" as const,
    };
    const listChildren = vi
      .fn()
      .mockImplementation(({ parentId, page }: { parentId: string | null; page: number }) => {
        if (parentId === null)
          return Promise.resolve({ items: [building, targetBranch], total: 2, page, pageSize: 50 });
        if (parentId === building.id)
          return Promise.resolve({ items: [source], total: 1, page, pageSize: 50 });
        if (parentId === targetBranch.id)
          return Promise.resolve({ items: [nestedTarget], total: 1, page, pageSize: 50 });
        return Promise.resolve({ items: [], total: 0, page, pageSize: 50 });
      });
    renderPage(
      { getProperty: vi.fn().mockResolvedValue(activeDetail), listChildren, searchSpaces: vi.fn() },
      ["rental_spaces:read", "rental_spaces:update"],
    );
    await screen.findByText("A 座");
    await user.click(screen.getByRole("button", { name: "展开 A 座" }));
    await user.click(await screen.findByRole("button", { name: "移动 101" }));
    expect(await screen.findByText("请选择目标父级")).toBeInTheDocument();
    expect(listChildren).not.toHaveBeenCalledWith({
      propertyId: detail.id,
      parentId: targetBranch.id,
      page: 1,
      pageSize: 50,
    });
    await user.click(screen.getByRole("button", { name: "展开候选 B 座" }));
    expect(await screen.findByRole("button", { name: "选择 B 单元" })).toBeInTheDocument();
    expect(listChildren).toHaveBeenCalledWith({
      propertyId: detail.id,
      parentId: targetBranch.id,
      page: 1,
      pageSize: 50,
    });
    await user.click(screen.getByRole("button", { name: "选择 B 单元" }));
    expect(screen.getByRole("button", { name: "确认移动" })).toBeEnabled();
  });

  it("shows the source descendants as disabled move targets after lazy expansion", async () => {
    const user = userEvent.setup();
    const activeDetail = { ...detail, isActive: true };
    const source = {
      ...inactiveRoom,
      hasChildren: true,
      parentId: null,
      isEffectivelyActive: true,
    };
    const sourceChild = {
      ...source,
      id: "room-101-child",
      parentId: source.id,
      name: "101 子空间",
      hasChildren: false,
    };
    const listChildren = vi
      .fn()
      .mockImplementation(({ parentId, page }: { parentId: string | null; page: number }) => {
        const items =
          parentId === null ? [source, building] : parentId === source.id ? [sourceChild] : [];
        return Promise.resolve({ items, total: items.length, page, pageSize: 50 });
      });
    renderPage(
      { getProperty: vi.fn().mockResolvedValue(activeDetail), listChildren, searchSpaces: vi.fn() },
      ["rental_spaces:read", "rental_spaces:update"],
    );
    await screen.findByText("A 座");
    await screen.findByText("101");
    await user.click(screen.getByRole("button", { name: "移动 101" }));
    await user.click(screen.getByRole("button", { name: "展开候选 101" }));
    expect(await screen.findByText("101（当前空间，不可作为目标）")).toBeInTheDocument();
    expect(
      await screen.findByText("101 子空间（当前空间的后代，不可作为目标）"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "选择 101 子空间" })).not.toBeInTheDocument();
  });

  it("does not offer a fourth-level target parent when moving a leaf", async () => {
    const user = userEvent.setup();
    const activeDetail = { ...detail, isActive: true };
    const source = { ...inactiveRoom, id: "source", parentId: null, isEffectivelyActive: true };
    const levelOne = { ...building, id: "l1", name: "L1" };
    const levelTwo = { ...building, id: "l2", parentId: levelOne.id, name: "L2" };
    const levelThree = { ...building, id: "l3", parentId: levelTwo.id, name: "L3" };
    const levelFour = {
      ...building,
      id: "l4",
      parentId: levelThree.id,
      name: "L4",
      hasChildren: false,
    };
    const listChildren = vi
      .fn()
      .mockImplementation(({ parentId, page }: { parentId: string | null; page: number }) => {
        const items =
          parentId === null
            ? [source, levelOne]
            : parentId === levelOne.id
              ? [levelTwo]
              : parentId === levelTwo.id
                ? [levelThree]
                : parentId === levelThree.id
                  ? [levelFour]
                  : [];
        return Promise.resolve({ items, total: items.length, page, pageSize: 50 });
      });
    renderPage(
      { getProperty: vi.fn().mockResolvedValue(activeDetail), listChildren, searchSpaces: vi.fn() },
      ["rental_spaces:read", "rental_spaces:update"],
    );
    await screen.findByText("101");
    await user.click(screen.getByRole("button", { name: "移动 101" }));
    await user.click(screen.getByRole("button", { name: "展开候选 L1" }));
    await user.click(await screen.findByRole("button", { name: "展开候选 L2" }));
    await user.click(await screen.findByRole("button", { name: "展开候选 L3" }));
    expect(listChildren).toHaveBeenLastCalledWith({
      propertyId: detail.id,
      parentId: levelThree.id,
      page: 1,
      pageSize: 50,
    });
    expect(await screen.findByText("L4（层级超限）")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "选择 L4" })).not.toBeInTheDocument();
  });

  it("offers every depth-valid target for a non-leaf source with a shallow actual subtree", async () => {
    const user = userEvent.setup();
    const activeDetail = { ...detail, isActive: true };
    const source = {
      ...inactiveRoom,
      id: "source",
      parentId: null,
      name: "浅层来源",
      hasChildren: true,
      isEffectivelyActive: true,
    };
    const levelOne = { ...building, id: "l1", name: "L1" };
    const levelTwo = { ...building, id: "l2", parentId: levelOne.id, name: "L2" };
    const listChildren = vi
      .fn()
      .mockImplementation(({ parentId, page }: { parentId: string | null; page: number }) => {
        const items =
          parentId === null ? [source, levelOne] : parentId === levelOne.id ? [levelTwo] : [];
        return Promise.resolve({ items, total: items.length, page, pageSize: 50 });
      });
    const getSpaceSubtreeDepth = vi.fn().mockResolvedValue({ relativeDepth: 1 });
    renderPage(
      {
        getProperty: vi.fn().mockResolvedValue(activeDetail),
        listChildren,
        searchSpaces: vi.fn(),
        getSpaceSubtreeDepth,
      },
      ["rental_spaces:read", "rental_spaces:update"],
    );

    await screen.findByText("浅层来源");
    await user.click(screen.getByRole("button", { name: "移动 浅层来源" }));
    await user.click(await screen.findByRole("button", { name: "展开候选 L1" }));
    expect(await screen.findByRole("button", { name: "选择 L2" })).toBeInTheDocument();
    expect(getSpaceSubtreeDepth).toHaveBeenCalledWith({ propertyId: detail.id, id: source.id });
  });
});

it("房产详情中的空间、当前房产合同独立重复查询，清空筛选刷新根节点", async () => {
  const listChildren = vi
    .fn()
    .mockResolvedValue({ items: [building], total: 1, page: 1, pageSize: 50 });
  const searchSpaces = vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  const listContracts = vi.fn().mockResolvedValue(contractPage);
  renderPage(
    { getProperty: vi.fn().mockResolvedValue(detail), listChildren, searchSpaces, listContracts },
    ["rental_spaces:read", "rental_contracts:read"],
  );
  await screen.findByText("A 座");
  const section = within(screen.getByRole("region", { name: "空间管理" }));
  const space = section.getByRole("button", { name: "查询" });
  const contracts = within(screen.getByRole("region", { name: "当前房产合同" })).getByRole(
    "button",
    { name: "查询" },
  );
  await userEvent.click(contracts);
  expect(listContracts).toHaveBeenCalledTimes(2);
  expect(listChildren).toHaveBeenCalledTimes(1);
  await userEvent.type(screen.getByLabelText("搜索空间"), "A");
  await userEvent.click(space);
  await waitFor(() => expect(space).toBeEnabled());
  await userEvent.click(space);
  expect(searchSpaces).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(space).toBeEnabled());
  await userEvent.click(section.getByRole("button", { name: "重置" }));
  expect(listChildren).toHaveBeenCalledTimes(2);
  expect(listContracts).toHaveBeenCalledTimes(2);
});
