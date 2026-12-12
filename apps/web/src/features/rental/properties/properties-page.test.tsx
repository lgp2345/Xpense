import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  PermissionKey,
  RentalPropertyDetail,
  RentalPropertyPage,
  RentalPropertySummary,
} from "@xpense/shared";
import { rentalPropertyBillingPermissions } from "@xpense/shared";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../services/api-client";
import type { ListRentalPropertiesQuery, RentalApi } from "../../../services/rental-api";
import { rentalKeys } from "../../../services/rental-query";
import { PropertyDetailPage } from "../spaces/property-detail-page";
import { PropertiesPage } from "./properties-page";

const property: RentalPropertySummary = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  name: "阳光公寓",
  type: "apartment_building",
  customTypeName: null,
  countryCode: "CN",
  province: "广东省",
  city: "深圳市",
  district: "南山区",
  addressLine: "科技园路 88 号",
  isActive: true,
  spaceCount: 12,
  rentableSpaceCount: 10,
  updatedAt: "2026-08-26T00:00:00.000Z",
};

function page(items: RentalPropertySummary[] = [property]): RentalPropertyPage {
  return { items, total: items.length, page: 1, pageSize: 20 };
}

const propertyWithNote: RentalPropertyDetail = {
  ...property,
  activeContractCount: 0,
  upcomingContractCount: 0,
  expiringSoonContractCount: 0,
  note: "保留的原始备注",
  createdAt: "2026-08-01T00:00:00.000Z",
};

function createApi(overrides: Partial<RentalApi> = {}): RentalApi {
  return {
    listProperties: vi.fn().mockResolvedValue(page()),
    getProperty: vi.fn(),
    createProperty: vi.fn().mockResolvedValue({
      ...property,
      activeContractCount: 0,
      upcomingContractCount: 0,
      expiringSoonContractCount: 0,
      note: null,
      createdAt: property.updatedAt,
    }),
    updateProperty: vi.fn().mockResolvedValue({
      ...property,
      activeContractCount: 0,
      upcomingContractCount: 0,
      expiringSoonContractCount: 0,
      note: null,
      createdAt: property.updatedAt,
    }),
    setPropertyStatus: vi.fn().mockResolvedValue({
      ...property,
      activeContractCount: 0,
      upcomingContractCount: 0,
      expiringSoonContractCount: 0,
      note: null,
      createdAt: property.updatedAt,
    }),
    deleteProperty: vi.fn().mockResolvedValue(undefined),
    listChildren: vi.fn(),
    searchSpaces: vi.fn(),
    getSpaceSubtreeDepth: vi.fn().mockResolvedValue({ relativeDepth: 0 }),
    createSpace: vi.fn(),
    batchCreateSpaces: vi.fn(),
    updateSpace: vi.fn(),
    moveSpace: vi.fn(),
    setSpaceStatus: vi.fn(),
    deleteSpace: vi.fn(),
    ...overrides,
  };
}

function renderPage({
  api = createApi(),
  initialSearch = {},
  permissions = ["rental_properties:read"] as readonly PermissionKey[],
  onSearchChange,
  onNavigate = () => undefined,
  onCreateContract = () => undefined,
  onGenerateBills = () => undefined,
  queryClient: providedQueryClient,
}: {
  api?: RentalApi;
  initialSearch?: ListRentalPropertiesQuery;
  permissions?: readonly PermissionKey[];
  onSearchChange?: (value: ListRentalPropertiesQuery) => void;
  onNavigate?: (propertyId: string) => void;
  onCreateContract?: (propertyId: string) => void;
  onGenerateBills?: (propertyId: string) => void;
  queryClient?: QueryClient;
} = {}) {
  const queryClient =
    providedQueryClient ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Harness() {
    const [search, setSearch] = useState(initialSearch);
    return (
      <PropertiesPage
        api={api}
        organizationId="org-a"
        permissions={permissions}
        search={search}
        onNavigate={onNavigate}
        onCreateContract={onCreateContract}
        onGenerateBills={onGenerateBills}
        onSearchChange={(next) => {
          onSearchChange?.(next);
          setSearch(next);
        }}
      />
    );
  }
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <Harness />
      </QueryClientProvider>,
    ),
  };
}

describe("PropertiesPage", () => {
  it("normalizes URL-scoped filters, resets paging, and sends them to the list API", async () => {
    const user = userEvent.setup();
    const api = createApi({
      listProperties: vi.fn(async (query = {}) => ({
        ...page(),
        page: query.page ?? 1,
        pageSize: query.pageSize ?? 20,
      })),
    });
    const onSearchChange = vi.fn();
    renderPage({
      api,
      initialSearch: { keyword: "  阳光 ", page: 2, pageSize: 50 },
      onSearchChange,
    });
    expect(await screen.findByText("阳光公寓")).toBeInTheDocument();
    expect(api.listProperties).toHaveBeenCalledWith({ keyword: "阳光", page: 2, pageSize: 50 });
    await user.clear(screen.getByRole("textbox", { name: "关键词" }));
    await user.type(screen.getByRole("textbox", { name: "关键词" }), "  花园  ");
    await user.click(screen.getByRole("button", { name: "查询" }));
    expect(onSearchChange).toHaveBeenLastCalledWith({
      keyword: "花园",
      page: undefined,
      pageSize: 50,
    });
  });

  it("renders loading, empty, and server failure states", async () => {
    let resolve: ((value: RentalPropertyPage) => void) | undefined;
    const pendingApi = createApi({
      listProperties: vi.fn(
        () =>
          new Promise<RentalPropertyPage>((done) => {
            resolve = done;
          }),
      ),
    });
    renderPage({ api: pendingApi });
    expect(screen.getByText("正在加载房产...")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "正在加载房产..." })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    resolve?.(page([]));
    expect(await screen.findByText("当前没有房产。")).toBeInTheDocument();
    renderPage({
      api: createApi({ listProperties: vi.fn().mockRejectedValue(new Error("offline")) }),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("加载房产失败");
  });

  it("keeps existing properties visible while refreshing in the background", async () => {
    const refresh = new Promise<RentalPropertyPage>(() => undefined);
    const api = createApi({
      listProperties: vi
        .fn()
        .mockResolvedValueOnce({ ...page(), total: 41 })
        .mockReturnValueOnce(refresh),
    });
    const { queryClient } = renderPage({ api });

    expect(await screen.findByText("阳光公寓")).toBeInTheDocument();
    void queryClient.invalidateQueries({ queryKey: rentalKeys.propertiesListRoot("org-a") });

    expect(await screen.findByRole("status", { name: "正在更新房产列表..." })).toBeInTheDocument();
    expect(screen.getByText("阳光公寓")).toBeInTheDocument();
    expect(screen.queryByText("正在加载房产...")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "下一页" })).toBeDisabled();
  });

  it("renders the desktop property table", async () => {
    renderPage();
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByText("共 12 个空间，可出租 10 个")).toBeInTheDocument();
  });

  it("renders viewer-safe, user-visible summary cards on a narrow screen", async () => {
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string): MediaQueryList => ({
        matches: query === "(max-width: 767px)",
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => true,
      }),
    });
    renderPage();
    const cards = await screen.findByTestId("property-cards");
    expect(cards).toHaveTextContent("阳光公寓");
    expect(cards).toHaveTextContent("公寓楼");
    expect(cards).toHaveTextContent("广东省 深圳市 南山区 科技园路 88 号");
    expect(cards).toHaveTextContent("共 12 个空间，可出租 10 个");
    expect(cards).toHaveTextContent("启用");
    expect(screen.getByRole("link", { name: "阳光公寓" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "编辑 阳光公寓" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "停用 阳光公寓" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "删除 阳光公寓" })).not.toBeInTheDocument();
    Object.defineProperty(window, "matchMedia", { configurable: true, value: originalMatchMedia });
  });

  it("shows editable mobile card actions only to authorized users", async () => {
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string): MediaQueryList => ({
        matches: query === "(max-width: 767px)",
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => true,
      }),
    });
    renderPage({
      permissions: [
        "rental_properties:read",
        "rental_properties:update",
        "rental_properties:delete",
      ],
    });
    await screen.findByTestId("property-cards");
    expect(screen.getByRole("button", { name: "编辑 阳光公寓" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "停用 阳光公寓" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "删除 阳光公寓" })).toBeInTheDocument();
    Object.defineProperty(window, "matchMedia", { configurable: true, value: originalMatchMedia });
  });

  it("preserves an existing note when an edit changes only the name", async () => {
    const user = userEvent.setup();
    let stored = propertyWithNote;
    const api = createApi({
      updateProperty: vi.fn(async (input) => {
        stored = { ...stored, ...input };
        return stored;
      }),
      getProperty: vi.fn(async () => stored),
    });
    renderPage({ api, permissions: ["rental_properties:read", "rental_properties:update"] });
    await screen.findByText("阳光公寓");
    await user.click(screen.getByRole("button", { name: "编辑 阳光公寓" }));
    expect(await screen.findByDisplayValue("保留的原始备注")).toBeInTheDocument();
    const name = screen.getByRole("textbox", { name: "房产名称" });
    await user.clear(name);
    await user.type(name, "阳光公寓二期");
    await user.click(screen.getByRole("button", { name: "保存房产" }));
    await waitFor(() => expect(api.updateProperty).toHaveBeenCalledOnce());
    expect(api.updateProperty).toHaveBeenCalledWith({ id: property.id, name: "阳光公寓二期" });
    expect(stored.note).toBe("保留的原始备注");

    stored = { ...stored, note: "保存后重新加载的备注" };
    await user.click(screen.getByRole("button", { name: "编辑 阳光公寓" }));
    expect(await screen.findByDisplayValue("保存后重新加载的备注")).toBeInTheDocument();
  });

  it("loads fresh notes on every reopen and ignores a detail request that resolves after closing", async () => {
    const user = userEvent.setup();
    let resolveFirst: ((value: RentalPropertyDetail) => void) | undefined;
    const getProperty = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<RentalPropertyDetail>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({ ...propertyWithNote, note: "重新打开后的最新备注" });
    const api = createApi({ getProperty });
    renderPage({ api, permissions: ["rental_properties:read", "rental_properties:update"] });
    await screen.findByText("阳光公寓");

    await user.click(screen.getByRole("button", { name: "编辑 阳光公寓" }));
    await user.click(screen.getByRole("button", { name: "取消" }));
    resolveFirst?.({ ...propertyWithNote, note: "过期备注" });

    await user.click(screen.getByRole("button", { name: "编辑 阳光公寓" }));
    expect(await screen.findByDisplayValue("重新打开后的最新备注")).toBeInTheDocument();
    expect(getProperty).toHaveBeenCalledTimes(2);
    expect(screen.queryByDisplayValue("过期备注")).not.toBeInTheDocument();
  });

  it("keeps the editor recoverable when loading the latest detail fails", async () => {
    const user = userEvent.setup();
    const api = createApi({ getProperty: vi.fn().mockRejectedValue(new Error("offline")) });
    renderPage({ api, permissions: ["rental_properties:read", "rental_properties:update"] });
    await screen.findByText("阳光公寓");

    await user.click(screen.getByRole("button", { name: "编辑 阳光公寓" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("加载房产详情失败");
    expect(screen.getByRole("textbox", { name: "房产名称" })).toHaveValue("阳光公寓");
  });

  it("removes a fresh property detail cache after deletion so real detail navigation observes 404", async () => {
    const user = userEvent.setup();
    const api = createApi({
      getProperty: vi.fn().mockRejectedValue(new ApiError(404, "NOT_FOUND", "missing")),
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
    });
    renderPage({
      api,
      permissions: ["rental_properties:read", "rental_properties:delete"],
      queryClient,
    });
    queryClient.setQueryData(rentalKeys.property("org-a", property.id), propertyWithNote);
    await screen.findByText("阳光公寓");
    await user.click(screen.getByRole("button", { name: "删除 阳光公寓" }));
    await user.click(screen.getByRole("button", { name: "确认删除" }));
    await waitFor(() => expect(api.deleteProperty).toHaveBeenCalledWith(property.id));
    render(
      <QueryClientProvider client={queryClient}>
        <PropertyDetailPage api={api} organizationId="org-a" propertyId={property.id} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("房产不存在或已被删除。")).toBeInTheDocument();
    expect(api.getProperty).toHaveBeenCalledWith(property.id);
  });

  it("creates, updates, toggles status, and deletes only after server success", async () => {
    const user = userEvent.setup();
    const api = createApi();
    renderPage({
      api,
      permissions: [
        "rental_properties:read",
        "rental_properties:create",
        "rental_properties:update",
        "rental_properties:delete",
      ],
    });
    await screen.findByText("阳光公寓");
    await user.click(screen.getByRole("button", { name: "新增房产" }));
    await user.type(screen.getByRole("textbox", { name: "房产名称" }), "新房产");
    await user.type(screen.getByRole("textbox", { name: "详细地址" }), "测试路 1 号");
    await user.click(screen.getByRole("button", { name: "创建房产" }));
    await waitFor(() =>
      expect(api.createProperty).toHaveBeenCalledWith(
        expect.objectContaining({ name: "新房产", addressLine: "测试路 1 号" }),
      ),
    );
    await user.click(screen.getByRole("button", { name: "编辑 阳光公寓" }));
    const name = screen.getByRole("textbox", { name: "房产名称" });
    await user.clear(name);
    await user.type(name, "阳光公寓二期");
    await user.click(screen.getByRole("button", { name: "保存房产" }));
    await waitFor(() =>
      expect(api.updateProperty).toHaveBeenCalledWith(
        expect.objectContaining({ id: property.id, name: "阳光公寓二期" }),
      ),
    );
    await user.click(screen.getByRole("button", { name: "停用 阳光公寓" }));
    await waitFor(() =>
      expect(api.setPropertyStatus).toHaveBeenCalledWith({ id: property.id, isActive: false }),
    );
    await user.click(screen.getByRole("button", { name: "删除 阳光公寓" }));
    await user.click(screen.getByRole("button", { name: "确认删除" }));
    await waitFor(() => expect(api.deleteProperty).toHaveBeenCalledWith(property.id));
  });

  it("keeps a conflicted row and gives deactivation guidance", async () => {
    const user = userEvent.setup();
    const api = createApi({
      deleteProperty: vi.fn().mockRejectedValue(new ApiError(409, "CONFLICT", "in use")),
    });
    renderPage({ api, permissions: ["rental_properties:read", "rental_properties:delete"] });
    await screen.findByText("阳光公寓");
    await user.click(screen.getByRole("button", { name: "删除 阳光公寓" }));
    await user.click(screen.getByRole("button", { name: "确认删除" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "该房产存在空间或账务关联，请改为停用",
    );
    expect(screen.getByText("阳光公寓")).toBeInTheDocument();
  });

  it("hides write actions for a viewer and navigates through the property name", async () => {
    const user = userEvent.setup();
    const navigate = vi.fn();
    renderPage({ onNavigate: navigate });
    await screen.findByText("阳光公寓");
    expect(screen.queryByRole("button", { name: "新增房产" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "编辑 阳光公寓" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "阳光公寓" }));
    expect(navigate).toHaveBeenCalledWith(property.id);
  });

  it("shows the contract entry only with create/read/update and carries the property seed", async () => {
    const user = userEvent.setup();
    const onCreateContract = vi.fn();
    const first = renderPage({
      permissions: [
        "rental_properties:read",
        "rental_contracts:create",
        "rental_contracts:read",
        "rental_contracts:update",
      ],
      onCreateContract,
    });
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "新建合同" }));
    expect(onCreateContract).toHaveBeenCalledWith(property.id);
    first.unmount();

    const withoutUpdate = renderPage({
      permissions: ["rental_properties:read", "rental_contracts:create", "rental_contracts:read"],
    });
    await screen.findAllByRole("table");
    expect(screen.queryAllByRole("button", { name: "新建合同" })).toHaveLength(0);
    withoutUpdate.unmount();
  });

  it("does not offer a contract entry for an inactive property on desktop", async () => {
    const onCreateContract = vi.fn();
    renderPage({
      api: createApi({
        listProperties: vi.fn().mockResolvedValue(page([{ ...property, isActive: false }])),
      }),
      permissions: [
        "rental_properties:read",
        "rental_contracts:create",
        "rental_contracts:read",
        "rental_contracts:update",
      ],
      onCreateContract,
    });

    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: "新建合同" })).not.toBeInTheDocument();
    expect(onCreateContract).not.toHaveBeenCalled();
  });

  it("does not offer a contract entry for an inactive property on mobile", async () => {
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string): MediaQueryList => ({
        matches: query === "(max-width: 767px)",
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => true,
      }),
    });
    const onCreateContract = vi.fn();
    renderPage({
      api: createApi({
        listProperties: vi.fn().mockResolvedValue(page([{ ...property, isActive: false }])),
      }),
      permissions: [
        "rental_properties:read",
        "rental_contracts:create",
        "rental_contracts:read",
        "rental_contracts:update",
      ],
      onCreateContract,
    });

    await screen.findByTestId("property-cards");
    expect(screen.queryByRole("button", { name: "新建合同" })).not.toBeInTheDocument();
    expect(onCreateContract).not.toHaveBeenCalled();
    Object.defineProperty(window, "matchMedia", { configurable: true, value: originalMatchMedia });
  });

  it("keeps the mobile contract entry clickable for an active property with all permissions", async () => {
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string): MediaQueryList => ({
        matches: query === "(max-width: 767px)",
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => true,
      }),
    });
    const user = userEvent.setup();
    const onCreateContract = vi.fn();
    renderPage({
      permissions: [
        "rental_properties:read",
        "rental_contracts:create",
        "rental_contracts:read",
        "rental_contracts:update",
      ],
      onCreateContract,
    });

    await screen.findByTestId("property-cards");
    await user.click(screen.getByRole("button", { name: "新建合同" }));
    expect(onCreateContract).toHaveBeenCalledWith(property.id);
    Object.defineProperty(window, "matchMedia", { configurable: true, value: originalMatchMedia });
  });
});

it.each([false, true])("房产出账入口在桌面/移动均可达 %s", async (mobile) => {
  const original = window.matchMedia;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: mobile && query === "(max-width: 767px)",
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
  try {
    const onGenerateBills = vi.fn();
    renderPage({ permissions: [...rentalPropertyBillingPermissions], onGenerateBills });
    await userEvent.click(await screen.findByRole("button", { name: "账单" }));
    expect(onGenerateBills).toHaveBeenCalledWith(property.id);
  } finally {
    Object.defineProperty(window, "matchMedia", { configurable: true, value: original });
  }
});
it.each(rentalPropertyBillingPermissions)("缺少 %s 隐藏出账入口", async (missing) => {
  renderPage({ permissions: rentalPropertyBillingPermissions.filter((p) => p !== missing) });
  await screen.findByRole("link", { name: property.name });
  expect(screen.queryByRole("button", { name: "账单" })).not.toBeInTheDocument();
});

it("同条件再查、切换条件和重置到缓存中的列表各请求一次", async () => {
  const api = createApi();
  const user = userEvent.setup();
  function Harness() {
    const [search, setSearch] = useState<ListRentalPropertiesQuery>({});
    return (
      <PropertiesPage
        api={api}
        organizationId="org"
        permissions={["rental_properties:read"]}
        search={search}
        onSearchChange={setSearch}
        onNavigate={vi.fn()}
      />
    );
  }
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { staleTime: 30000 } } })}
    >
      <Harness />
    </QueryClientProvider>,
  );
  await screen.findByText(property.name);
  const search = screen.getByRole("button", { name: "查询" });
  await user.click(search);
  expect(api.listProperties).toHaveBeenCalledTimes(2);
  await user.type(screen.getByRole("textbox", { name: "关键词" }), "阳光");
  await user.click(search);
  expect(api.listProperties).toHaveBeenCalledTimes(3);
  expect(api.listProperties).toHaveBeenLastCalledWith({ keyword: "阳光", page: 1, pageSize: 20 });
  await user.click(screen.getByRole("button", { name: "重置" }));
  expect(api.listProperties).toHaveBeenCalledTimes(4);
  expect(api.listProperties).toHaveBeenLastCalledWith({ page: 1, pageSize: 20 });
});
