import { permissionKeys } from "@xpense/shared";
import { describe, expect, it } from "vitest";

import {
  copyMenuTemplate,
  DEFAULT_MENU_TEMPLATE,
  type MenuTemplateInsert,
} from "./menu-template.js";
import { buildPermissionTree, completePermissionSelection } from "./permission-tree.js";
import { RENTAL_MENU_TEMPLATE } from "./rental-menu-template.js";

describe("DEFAULT_MENU_TEMPLATE", () => {
  it("includes organization settings and its independent update action", () => {
    expect(DEFAULT_MENU_TEMPLATE.find((n) => n.routeKey === "OrganizationSettings")).toMatchObject({
      permissionCode: "organization_settings:read",
      keepAlive: false,
    });
    expect(
      DEFAULT_MENU_TEMPLATE.find((n) => n.permissionCode === "organization_settings:update"),
    ).toMatchObject({ parentTemplateKey: "organization-settings", type: "button" });
  });
  it("adds independent bill read, generate and adjustment entries", () => {
    expect(RENTAL_MENU_TEMPLATE.find((node) => node.routeKey === "RentalBills")).toMatchObject({
      parentTemplateKey: "rental",
      permissionCode: "rental_bills:read",
      isVisible: true,
    });
    expect(RENTAL_MENU_TEMPLATE.find((node) => node.routeKey === "RentalBillDetail")).toMatchObject(
      { parentTemplateKey: "rental-bills", isVisible: false },
    );
    expect(
      RENTAL_MENU_TEMPLATE.filter(
        (node) => node.parentTemplateKey === "rental-bills" && node.type === "button",
      ).map((node) => node.permissionCode),
    ).toEqual([
      "rental_bills:generate",
      "rental_bills:adjust",
      "rental_bills:print",
      "rental_period_bills:generate",
      "rental_period_bills:void",
      "rental_receipts:create",
      "rental_receipts:revoke",
      "rental_refunds:create",
      "rental_refunds:revoke",
    ]);
    expect(RENTAL_MENU_TEMPLATE.find((node) => node.routeKey === "RentalSettlement")).toMatchObject(
      {
        parentTemplateKey: "rental-bills",
        permissionCode: "rental_settlements:read",
        isVisible: false,
        keepAlive: false,
      },
    );
    expect(
      RENTAL_MENU_TEMPLATE.filter(
        (node) => node.parentTemplateKey === "rental-settlement" && node.type === "button",
      ).map((node) => node.permissionCode),
    ).toEqual(["rental_settlements:confirm"]);
  });
  it("includes tenant, contract, and contract creation routes in the rental template", () => {
    expect(RENTAL_MENU_TEMPLATE.map(({ templateKey }) => templateKey)).toEqual(
      expect.arrayContaining(["rental-tenants", "rental-contracts", "rental-contracts.create"]),
    );
  });

  it("defines every tenant and contract route and action under its exact parent", () => {
    const tenantContractNodes = RENTAL_MENU_TEMPLATE.filter(
      ({ templateKey }) =>
        templateKey.startsWith("rental-tenant") || templateKey.startsWith("rental-contract"),
    ).map((node) => ({
      key: node.templateKey,
      parent: node.parentTemplateKey,
      type: node.type,
      route: node.routeKey,
      permission: node.permissionCode,
      visible: node.isVisible,
      keepAlive: node.keepAlive,
    }));

    expect(tenantContractNodes).toEqual([
      {
        key: "rental-tenants",
        parent: "rental",
        type: "menu",
        route: "RentalTenants",
        permission: "rental_tenants:read",
        visible: true,
        keepAlive: true,
      },
      {
        key: "rental-tenant-detail",
        parent: "rental-tenants",
        type: "menu",
        route: "RentalTenantDetail",
        permission: "rental_tenants:read",
        visible: false,
        keepAlive: false,
      },
      {
        key: "rental-tenants.create",
        parent: "rental-tenants",
        type: "button",
        route: null,
        permission: "rental_tenants:create",
        visible: null,
        keepAlive: null,
      },
      {
        key: "rental-tenants.update",
        parent: "rental-tenants",
        type: "button",
        route: null,
        permission: "rental_tenants:update",
        visible: null,
        keepAlive: null,
      },
      {
        key: "rental-tenants.delete",
        parent: "rental-tenants",
        type: "button",
        route: null,
        permission: "rental_tenants:delete",
        visible: null,
        keepAlive: null,
      },
      {
        key: "rental-tenants.sensitive-read",
        parent: "rental-tenants",
        type: "button",
        route: null,
        permission: "rental_tenants:sensitive_read",
        visible: null,
        keepAlive: null,
      },
      {
        key: "rental-contracts",
        parent: "rental",
        type: "menu",
        route: "RentalContracts",
        permission: "rental_contracts:read",
        visible: true,
        keepAlive: true,
      },
      {
        key: "rental-contract-detail",
        parent: "rental-contracts",
        type: "menu",
        route: "RentalContractDetail",
        permission: "rental_contracts:read",
        visible: false,
        keepAlive: false,
      },
      {
        key: "rental-contracts.create",
        parent: "rental-contracts",
        type: "menu",
        route: "RentalContractCreate",
        permission: "rental_contracts:create",
        visible: false,
        keepAlive: false,
      },
      {
        key: "rental-contracts.create-action",
        parent: "rental-contracts",
        type: "button",
        route: null,
        permission: "rental_contracts:create",
        visible: null,
        keepAlive: null,
      },
      {
        key: "rental-contracts.update",
        parent: "rental-contracts",
        type: "button",
        route: null,
        permission: "rental_contracts:update",
        visible: null,
        keepAlive: null,
      },
      {
        key: "rental-contracts.delete",
        parent: "rental-contracts",
        type: "button",
        route: null,
        permission: "rental_contracts:delete",
        visible: null,
        keepAlive: null,
      },
    ]);
  });

  it("covers every registered management route", () => {
    const routeKeys = DEFAULT_MENU_TEMPLATE.flatMap((node) =>
      node.type === "menu" && node.routeKey ? [node.routeKey] : [],
    );

    expect(routeKeys).toEqual([
      "Dashboard",
      "RentalProperties",
      "RentalPropertyDetail",
      "RentalTenants",
      "RentalTenantDetail",
      "RentalContracts",
      "RentalContractDetail",
      "RentalContractCreate",
      "RentalBills",
      "RentalBillDetail",
      "RentalSettlement",
      "PrintTemplates",
      "PrintTemplateCreate",
      "PrintTemplateDesigner",
      "OrganizationSettings",
      "Members",
      "Roles",
      "Menus",
      "Sessions",
      "AuditLogs",
      "AiUsage",
      "AiQuotas",
      "AiUsageDetails",
    ]);
  });

  it("does not register bookkeeping pages, menu nodes, or permissions", () => {
    const removedRoutes = new Set(["Transactions", "Accounts", "Categories"]);
    const removedPermissions = new Set([
      "ledgers:read",
      "accounts:read",
      "accounts:create",
      "accounts:update",
      "accounts:delete",
      "categories:read",
      "categories:create",
      "categories:update",
      "categories:delete",
      "transactions:read",
      "transactions:create",
      "transactions:update",
      "transactions:delete",
      "statistics:read",
    ]);

    expect(DEFAULT_MENU_TEMPLATE.map((node) => node.templateKey)).not.toContain("bookkeeping");
    expect(DEFAULT_MENU_TEMPLATE.some((node) => removedRoutes.has(node.routeKey ?? ""))).toBe(
      false,
    );
    expect(
      DEFAULT_MENU_TEMPLATE.some((node) => removedPermissions.has(node.permissionCode ?? "")),
    ).toBe(false);
  });

  it("sorts dashboard before access control", () => {
    const dashboard = DEFAULT_MENU_TEMPLATE.find((node) => node.templateKey === "dashboard");
    const accessControl = DEFAULT_MENU_TEMPLATE.find(
      (node) => node.templateKey === "access-control",
    );

    expect(dashboard?.sortOrder).toBeLessThan(accessControl?.sortOrder ?? Number.MIN_SAFE_INTEGER);
  });

  it("defines the rental hierarchy with hidden detail/create pages and every action button", () => {
    const rentalNodes = DEFAULT_MENU_TEMPLATE.filter(
      (node) => node.templateKey === "rental" || node.templateKey.startsWith("rental-"),
    ).map((node) => ({
      key: node.templateKey,
      parent: node.parentTemplateKey,
      type: node.type,
      route: node.routeKey,
      permission: node.permissionCode,
      visible: node.isVisible,
      keepAlive: node.keepAlive,
    }));

    expect(rentalNodes).toEqual([
      {
        key: "rental",
        parent: null,
        type: "directory",
        route: null,
        permission: null,
        visible: true,
        keepAlive: null,
      },
      {
        key: "rental-properties",
        parent: "rental",
        type: "menu",
        route: "RentalProperties",
        permission: "rental_properties:read",
        visible: true,
        keepAlive: true,
      },
      {
        key: "rental-property-detail",
        parent: "rental-properties",
        type: "menu",
        route: "RentalPropertyDetail",
        permission: "rental_properties:read",
        visible: false,
        keepAlive: false,
      },
      ...[
        "rental_properties:create",
        "rental_properties:update",
        "rental_properties:delete",
        "rental_spaces:create",
        "rental_spaces:update",
        "rental_spaces:delete",
      ].map((permission) =>
        expect.objectContaining({
          parent: "rental-properties",
          type: "button",
          route: null,
          permission,
        }),
      ),
      {
        key: "rental-tenants",
        parent: "rental",
        type: "menu",
        route: "RentalTenants",
        permission: "rental_tenants:read",
        visible: true,
        keepAlive: true,
      },
      {
        key: "rental-tenant-detail",
        parent: "rental-tenants",
        type: "menu",
        route: "RentalTenantDetail",
        permission: "rental_tenants:read",
        visible: false,
        keepAlive: false,
      },
      ...[
        "rental_tenants:create",
        "rental_tenants:update",
        "rental_tenants:delete",
        "rental_tenants:sensitive_read",
      ].map((permission) =>
        expect.objectContaining({
          parent: "rental-tenants",
          type: "button",
          route: null,
          permission,
        }),
      ),
      {
        key: "rental-contracts",
        parent: "rental",
        type: "menu",
        route: "RentalContracts",
        permission: "rental_contracts:read",
        visible: true,
        keepAlive: true,
      },
      {
        key: "rental-contract-detail",
        parent: "rental-contracts",
        type: "menu",
        route: "RentalContractDetail",
        permission: "rental_contracts:read",
        visible: false,
        keepAlive: false,
      },
      {
        key: "rental-contracts.create",
        parent: "rental-contracts",
        type: "menu",
        route: "RentalContractCreate",
        permission: "rental_contracts:create",
        visible: false,
        keepAlive: false,
      },
      ...["rental_contracts:create", "rental_contracts:update", "rental_contracts:delete"].map(
        (permission) =>
          expect.objectContaining({
            parent: "rental-contracts",
            type: "button",
            route: null,
            permission,
          }),
      ),
      {
        key: "rental-bills",
        parent: "rental",
        type: "menu",
        route: "RentalBills",
        permission: "rental_bills:read",
        visible: true,
        keepAlive: true,
      },
      {
        key: "rental-bill-detail",
        parent: "rental-bills",
        type: "menu",
        route: "RentalBillDetail",
        permission: "rental_bills:read",
        visible: false,
        keepAlive: false,
      },
      {
        key: "rental-settlement",
        parent: "rental-bills",
        type: "menu",
        route: "RentalSettlement",
        permission: "rental_settlements:read",
        visible: false,
        keepAlive: false,
      },
      {
        key: "rental-settlement.confirm",
        parent: "rental-settlement",
        type: "button",
        route: null,
        permission: "rental_settlements:confirm",
        visible: null,
        keepAlive: null,
      },
      {
        key: "rental-bills.generate",
        parent: "rental-bills",
        type: "button",
        route: null,
        permission: "rental_bills:generate",
        visible: null,
        keepAlive: null,
      },
      {
        key: "rental-bills.adjust",
        parent: "rental-bills",
        type: "button",
        route: null,
        permission: "rental_bills:adjust",
        visible: null,
        keepAlive: null,
      },
      ...[
        ["rental-bills.print", "rental-bills", "rental_bills:print"],
        ["rental-spaces.read", "rental-properties", "rental_spaces:read"],
        ["rental-charges.read", "rental-contracts", "rental_charges:read"],
        ["rental-charges.update", "rental-contracts", "rental_charges:update"],
        ["rental-meters.read", "rental-contracts", "rental_meters:read"],
        ["rental-meters.update", "rental-contracts", "rental_meters:update"],
        ["rental-period-bills.generate", "rental-bills", "rental_period_bills:generate"],
        ["rental-period-bills.void", "rental-bills", "rental_period_bills:void"],
        ["rental-receipts.create", "rental-bills", "rental_receipts:create"],
        ["rental-receipts.revoke", "rental-bills", "rental_receipts:revoke"],
        ["rental-refunds.create", "rental-bills", "rental_refunds:create"],
        ["rental-refunds.revoke", "rental-bills", "rental_refunds:revoke"],
      ].map(([key, parent, permission]) => ({
        key,
        parent,
        permission,
        type: "button",
        route: null,
        visible: null,
        keepAlive: null,
      })),
    ]);
  });

  it("gives every non-root node an existing parent that is inserted first", () => {
    const indexByTemplateKey = new Map(
      DEFAULT_MENU_TEMPLATE.map((node, index) => [node.templateKey, index]),
    );

    for (const [index, node] of DEFAULT_MENU_TEMPLATE.entries()) {
      if (!node.parentTemplateKey) {
        continue;
      }

      const parentIndex = indexByTemplateKey.get(node.parentTemplateKey);

      expect(parentIndex).toBeTypeOf("number");
      expect(parentIndex).toBeLessThan(index);
    }
  });

  it("keeps every template key unique when focused templates are aggregated", () => {
    const templateKeys = DEFAULT_MENU_TEMPLATE.map((node) => node.templateKey);

    expect(new Set(templateKeys).size).toBe(templateKeys.length);
    expect(templateKeys.filter((key) => key === "access-control")).toHaveLength(1);
  });

  it("includes the action permissions for menu management", () => {
    const menuActions = DEFAULT_MENU_TEMPLATE.filter(
      (node) => node.parentTemplateKey === "menus",
    ).map((node) => node.permissionCode);

    expect(menuActions).toEqual(["menus:create", "menus:update", "menus:delete"]);
  });

  it("includes every supported management action as a button", () => {
    const buttonPermissions = DEFAULT_MENU_TEMPLATE.filter((node) => node.type === "button").map(
      (node) => node.permissionCode,
    );

    expect(buttonPermissions).toEqual([
      "rental_properties:create",
      "rental_properties:update",
      "rental_properties:delete",
      "rental_spaces:create",
      "rental_spaces:update",
      "rental_spaces:delete",
      "rental_tenants:create",
      "rental_tenants:update",
      "rental_tenants:delete",
      "rental_tenants:sensitive_read",
      "rental_contracts:create",
      "rental_contracts:update",
      "rental_contracts:delete",
      "rental_settlements:confirm",
      "rental_bills:generate",
      "rental_bills:adjust",
      "rental_bills:print",
      "rental_spaces:read",
      "rental_charges:read",
      "rental_charges:update",
      "rental_meters:read",
      "rental_meters:update",
      "rental_period_bills:generate",
      "rental_period_bills:void",
      "rental_receipts:create",
      "rental_receipts:revoke",
      "rental_refunds:create",
      "rental_refunds:revoke",
      "print_templates:update",
      "print_templates:delete",
      "organization_settings:update",
      "members:create",
      "members:update",
      "members:disable",
      "members:enable",
      "roles:create",
      "roles:update",
      "roles:delete",
      "roles:permissions:update",
      "menus:create",
      "menus:update",
      "menus:delete",
      "sessions:revoke",
      "ai_quotas:update",
      "ai_quotas:batch_update",
    ]);
  });

  it("contains only internal navigation, whose paths are derived by the API", () => {
    const navigationNodes = DEFAULT_MENU_TEMPLATE.filter((node) => node.type === "menu");

    expect(navigationNodes.every((node) => node.isExternal === false)).toBe(true);
  });
});

describe("copyMenuTemplate", () => {
  it("copies the complete new rental action permissions under their business pages", async () => {
    const executor = new InMemoryMenuTemplateExecutor();
    await copyMenuTemplate("organization-1", executor);
    const expected = [
      ["rental_bills:print", "RentalBills"],
      ["rental_spaces:read", "RentalProperties"],
      ["rental_charges:read", "RentalContracts"],
      ["rental_charges:update", "RentalContracts"],
      ["rental_meters:read", "RentalContracts"],
      ["rental_meters:update", "RentalContracts"],
      ["rental_period_bills:generate", "RentalBills"],
      ["rental_period_bills:void", "RentalBills"],
      ["rental_receipts:create", "RentalBills"],
      ["rental_receipts:revoke", "RentalBills"],
      ["rental_refunds:create", "RentalBills"],
      ["rental_refunds:revoke", "RentalBills"],
    ];
    for (const [permissionCode, routeKey] of expected) {
      const nodes = executor.rows.filter((row) => row.permissionCode === permissionCode);
      expect(nodes).toHaveLength(1);
      expect(nodes[0]).toMatchObject({
        type: "button",
        parentId: executor.rows.find((row) => row.routeKey === routeKey)?.id,
        routeKey: null,
        isVisible: null,
      });
    }
    const rows = executor.rows;
    const tree = buildPermissionTree(
      rows,
      permissionKeys.map((key) => ({ key, name: key })),
    );
    const unmapped = tree.find((node) => node.name === "其他权限");
    const newPermissions = [
      ...expected.map(([key]) => key),
      ...permissionKeys.filter((k) => k.startsWith("print_templates:")),
    ];
    const print = tree.find((n) => n.name === "打印模板");
    expect(
      print?.children
        .flatMap((n) => [n.permissionCode, ...n.children.map((c) => c.permissionCode)])
        .sort(),
    ).toEqual([
      "print_templates:create",
      "print_templates:delete",
      "print_templates:read",
      "print_templates:update",
    ]);
    expect(completePermissionSelection(rows, ["print_templates:create"])).toEqual([
      "print_templates:create",
    ]);
    expect(
      unmapped?.children.filter((node) => newPermissions.includes(node.permissionCode ?? "")) ?? [],
    ).toEqual([]);
    expect(completePermissionSelection(rows, ["rental_period_bills:void"])).toEqual([
      "rental_bills:read",
      "rental_period_bills:void",
    ]);
  });

  it("persists children with the generated numeric ID of their template parent", async () => {
    const executor = new InMemoryMenuTemplateExecutor();

    await copyMenuTemplate("organization-1", executor);

    const accessControl = executor.rows.find((row) => row.name === "访问控制");
    const members = executor.rows.find((row) => row.routeKey === "Members");
    const memberCreate = executor.rows.find((row) => row.permissionCode === "members:create");

    expect(accessControl).toMatchObject({ parentId: null, type: "directory" });
    expect(members).toMatchObject({ parentId: accessControl?.id, type: "menu", path: null });
    expect(memberCreate).toMatchObject({ parentId: members?.id, type: "button", routeKey: null });
    expect(executor.rows.every((row) => "templateKey" in row === false)).toBe(true);
  });
});

class InMemoryMenuTemplateExecutor {
  readonly rows: Array<MenuTemplateInsert & { id: number }> = [];

  async insertMenu(input: MenuTemplateInsert): Promise<number> {
    const id = this.rows.length + 1;

    this.rows.push({ ...input, id });
    return id;
  }
}
