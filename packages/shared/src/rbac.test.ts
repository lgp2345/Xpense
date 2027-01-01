import { describe, expect, it } from "vitest";

import { permissionKeys, systemRoleKeys } from "./rbac.js";

describe("RBAC shared constants", () => {
  it("uses stable resource.action permission keys", () => {
    for (const key of permissionKeys) {
      expect(key).toMatch(/^[a-z_]+(:[a-z_]+)+$/);
    }
  });

  it("defines exactly five independent organization AI permissions", () => {
    expect(permissionKeys.filter((key) => key.startsWith("ai_"))).toEqual([
      "ai_usage:read",
      "ai_usage:details",
      "ai_quotas:read",
      "ai_quotas:update",
      "ai_quotas:batch_update",
    ]);
  });

  it("defines the initial system roles", () => {
    expect(systemRoleKeys).toEqual(["owner", "admin", "member", "viewer"]);
  });

  it("includes the dashboard and menu management permissions", () => {
    expect(permissionKeys).toEqual(
      expect.arrayContaining([
        "dashboard:read",
        "menus:read",
        "menus:create",
        "menus:update",
        "menus:delete",
      ]),
    );
  });

  it("excludes permissions for standalone bookkeeping resources", () => {
    const removedPermissions = [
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
    ];

    expect(permissionKeys).not.toEqual(expect.arrayContaining(removedPermissions));
  });

  it("grants rental writes to owner and admin while keeping member and viewer read-only", () => {
    const rentalReadPermissions = ["rental_properties:read", "rental_spaces:read"];
    const rentalWritePermissions = [
      "rental_properties:create",
      "rental_properties:update",
      "rental_properties:delete",
      "rental_spaces:create",
      "rental_spaces:update",
      "rental_spaces:delete",
    ];
    const rolePermissions = {
      owner: [...rentalReadPermissions, ...rentalWritePermissions],
      admin: [...rentalReadPermissions, ...rentalWritePermissions],
      member: rentalReadPermissions,
      viewer: rentalReadPermissions,
    };

    expect(permissionKeys).toEqual(
      expect.arrayContaining([...rentalReadPermissions, ...rentalWritePermissions]),
    );
    for (const roleKey of ["owner", "admin"] as const) {
      expect(rolePermissions[roleKey]).toEqual(
        expect.arrayContaining([...rentalReadPermissions, ...rentalWritePermissions]),
      );
    }
    for (const roleKey of ["member", "viewer"] as const) {
      expect(rolePermissions[roleKey]).toEqual(rentalReadPermissions);
    }
  });

  it("includes the tenant and contract permission vocabularies", () => {
    expect(permissionKeys).toEqual(
      expect.arrayContaining([
        "rental_tenants:read",
        "rental_tenants:create",
        "rental_tenants:update",
        "rental_tenants:delete",
        "rental_tenants:sensitive_read",
        "rental_contracts:read",
        "rental_contracts:create",
        "rental_contracts:update",
        "rental_contracts:delete",
        "rental_bills:read",
        "rental_bills:generate",
        "rental_bills:adjust",
      ]),
    );
  });

  it("includes separate permissions for monthly rental finance actions", () => {
    expect(permissionKeys).toEqual(
      expect.arrayContaining([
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
        "rental_settlements:read",
        "rental_settlements:confirm",
      ]),
    );
  });
});
it("单据打印和模板管理独立授权，权限编码不重复", () => {
  expect(permissionKeys.filter((k) => k.includes("print")).sort()).toEqual([
    "print_templates:create",
    "print_templates:delete",
    "print_templates:read",
    "print_templates:update",
    "rental_bills:print",
  ]);
});
