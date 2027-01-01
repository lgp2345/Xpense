import type { PermissionKey } from "./rbac.js";

export const ROUTE_DEFINITIONS = {
  Dashboard: { path: "/" },
  OrganizationSettings: { path: "/organization-settings" },
  Members: { path: "/members" },
  Roles: { path: "/roles" },
  Sessions: { path: "/sessions" },
  AuditLogs: { path: "/audit-logs" },
  Menus: { path: "/menus" },
  RentalProperties: { path: "/rentals/properties" },
  RentalPropertyDetail: { path: "/rentals/properties/$propertyId" },
  RentalTenants: { path: "/rentals/tenants" },
  RentalTenantDetail: { path: "/rentals/tenants/$tenantId" },
  RentalContracts: { path: "/rentals/contracts" },
  RentalContractDetail: { path: "/rentals/contracts/$contractId" },
  RentalContractCreate: { path: "/rentals/contracts/new" },
  PrintTemplates: { path: "/print/templates" },
  PrintTemplateCreate: { path: "/print/templates/new" },
  PrintTemplateDesigner: { path: "/print/templates/$templateId" },
  RentalBills: { path: "/rentals/bills" },
  RentalBillDetail: { path: "/rentals/bills/$billId" },
  RentalSettlement: { path: "/rentals/settlements/$contractId" },
  AiUsage: { path: "/ai-usage" },
  AiQuotas: { path: "/ai-usage/quotas" },
  AiUsageDetails: { path: "/ai-usage/details" },
} as const;

/** 仅决定能否打开标准额度入口，不授予读取整表或其他操作的权限。 */
export function canOpenAiQuotaMenu(keys: readonly PermissionKey[]): boolean {
  return (
    keys.includes("ai_quotas:read") ||
    keys.includes("ai_quotas:update") ||
    keys.includes("ai_quotas:batch_update")
  );
}

export type RouteKey = keyof typeof ROUTE_DEFINITIONS;

export const menuTypes = ["directory", "menu", "button"] as const;

export type MenuType = (typeof menuTypes)[number];

export const menuIconKeys = [
  "LayoutDashboard",
  "MonitorSmartphone",
  "ScrollText",
  "Shield",
  "ShieldCheck",
  "Users",
  "ReceiptText",
  "WalletCards",
  "Shapes",
  "Building2",
] as const;

export type MenuIconKey = (typeof menuIconKeys)[number];

type MenuNodeBase = {
  id: number;
  parentId: number | null;
  name: string;
  sortOrder: number;
};

type MenuDirectoryNode = MenuNodeBase & {
  type: "directory";
  icon: MenuIconKey | null;
  isVisible: boolean;
  routeKey: null;
  path: null;
  url: null;
  permissionCode: null;
  isExternal: null;
  keepAlive: null;
  children: MenuConfigurationNode[];
};

type InternalMenuNodeFor<Key extends RouteKey> = MenuNodeBase & {
  type: "menu";
  icon: MenuIconKey | null;
  isVisible: boolean;
  routeKey: Key;
  path: (typeof ROUTE_DEFINITIONS)[Key]["path"];
  url: null;
  permissionCode: PermissionKey;
  isExternal: false;
  keepAlive: boolean;
  children: MenuConfigurationNode[];
};

type InternalMenuNode = {
  [Key in RouteKey]: InternalMenuNodeFor<Key>;
}[RouteKey];

type ExternalMenuNode = MenuNodeBase & {
  type: "menu";
  icon: MenuIconKey | null;
  isVisible: boolean;
  routeKey: null;
  path: null;
  url: string;
  permissionCode: PermissionKey;
  isExternal: true;
  keepAlive: null;
  children: MenuConfigurationNode[];
};

type MenuButtonNode = MenuNodeBase & {
  type: "button";
  icon: null;
  isVisible: null;
  routeKey: null;
  path: null;
  url: null;
  permissionCode: PermissionKey;
  isExternal: null;
  keepAlive: null;
  children: MenuConfigurationNode[];
};

export type MenuConfigurationNode =
  | MenuDirectoryNode
  | InternalMenuNode
  | ExternalMenuNode
  | MenuButtonNode;

interface AuthorizedMenuChildren {
  children: AuthorizedMenuNode[];
}

type AuthorizedMenuDirectoryNode = Omit<MenuDirectoryNode, "children"> & AuthorizedMenuChildren;

type AuthorizedInternalMenuNode = {
  [Key in RouteKey]: Omit<InternalMenuNodeFor<Key>, "children"> & AuthorizedMenuChildren;
}[RouteKey];

type AuthorizedExternalMenuNode = Omit<ExternalMenuNode, "children"> & AuthorizedMenuChildren;

export type AuthorizedMenuNode =
  | AuthorizedMenuDirectoryNode
  | AuthorizedInternalMenuNode
  | AuthorizedExternalMenuNode;

export type PermissionTreeNode =
  | {
      id: number | null;
      parentId: number | null;
      type: "directory";
      name: string;
      permissionCode: null;
      children: PermissionTreeNode[];
    }
  | {
      id: number;
      parentId: number | null;
      type: "menu" | "button";
      name: string;
      permissionCode: PermissionKey;
      children: PermissionTreeNode[];
    };
