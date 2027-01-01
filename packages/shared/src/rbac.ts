// ── 仪表盘 ──────────────────────────────────────
const dashboardPermissions = ["dashboard:read"] as const;

// ── 菜单管理 ──────────────────────────────────────
const menuPermissions = ["menus:read", "menus:create", "menus:update", "menus:delete"] as const;

// ── 成员管理 ──────────────────────────────────────
const memberPermissions = [
  "members:read",
  "members:create",
  "members:update",
  "members:disable",
  "members:enable",
] as const;

// ── 角色管理 ──────────────────────────────────────
const rolePermissions = [
  "roles:read",
  "roles:create",
  "roles:update",
  "roles:delete",
  "roles:permissions:update",
  "permissions:read",
] as const;

// ── 会话管理 ──────────────────────────────────────
const sessionPermissions = ["sessions:read", "sessions:revoke"] as const;

// ── 审计日志 ──────────────────────────────────────
const auditPermissions = ["audit_logs:read"] as const;

// ── 租赁 ──────────────────────────────────────────
const rentalPermissions = [
  "rental_properties:read",
  "rental_properties:create",
  "rental_properties:update",
  "rental_properties:delete",
  "rental_spaces:read",
  "rental_spaces:create",
  "rental_spaces:update",
  "rental_spaces:delete",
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
  "rental_bills:print",
] as const;

const rentalFinancePermissions = [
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
] as const;

const printTemplatePermissions = [
  "print_templates:read",
  "print_templates:create",
  "print_templates:update",
  "print_templates:delete",
] as const;

export const aiBillingPermissions = [
  "ai_usage:read",
  "ai_usage:details",
  "ai_quotas:read",
  "ai_quotas:update",
  "ai_quotas:batch_update",
] as const;

const organizationSettingsPermissions = [
  "organization_settings:read",
  "organization_settings:update",
] as const;

// ── 汇总（不修改此行逻辑）─────────────────────────
export const permissionKeys = [
  ...dashboardPermissions,
  ...organizationSettingsPermissions,
  ...menuPermissions,
  ...memberPermissions,
  ...rolePermissions,
  ...sessionPermissions,
  ...auditPermissions,
  ...rentalPermissions,
  ...rentalFinancePermissions,
  ...printTemplatePermissions,
  ...aiBillingPermissions,
] as const;

export type PermissionKey = (typeof permissionKeys)[number];

export const systemRoleKeys = ["owner", "admin", "member", "viewer"] as const;

export type SystemRoleKey = (typeof systemRoleKeys)[number];

export const clientTypes = ["web_pc", "web_mobile", "app_ios", "app_android"] as const;

export type ClientType = (typeof clientTypes)[number];
