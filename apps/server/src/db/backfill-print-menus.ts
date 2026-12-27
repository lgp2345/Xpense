import { Logger } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { BILLING_MENU_TEMPLATE } from "../modules/iam/billing-menu-template.js";
import type { MenuTemplateExecutor } from "../modules/iam/menu-template.js";
import { createMenuTemplateExecutor } from "../modules/iam/menu-template-executor.js";
import { PRINT_MENU_TEMPLATE } from "../modules/iam/print-menu-template.js";
import type { AppDbTransaction } from "./db.module.js";
import { menus, organizations } from "./schema.js";

type Existing = Pick<
  typeof menus.$inferSelect,
  "id" | "parentId" | "type" | "routeKey" | "name" | "permissionCode"
>;
const additions = [
  ...PRINT_MENU_TEMPLATE,
  ...BILLING_MENU_TEMPLATE.filter((n) => n.permissionCode === "rental_bills:print"),
];
/** 优先从现有路由反查目录，目录改名后仍可复用。无法确定归属时保留原状。 */
export async function fillOrganizationPrintMenus(
  organizationId: string,
  rows: readonly Existing[],
  executor: MenuTemplateExecutor,
) {
  const keys = new Map<string, number>();
  const skipped: string[] = [];
  const bills = rows.filter((r) => r.routeKey === "RentalBills" && r.type === "menu");
  if (bills.length === 1 && bills[0]) keys.set("rental-bills", bills[0].id);
  const anchors = rows.filter(
    (r) => r.routeKey === "PrintTemplates" || r.routeKey === "PrintTemplateCreate",
  );
  const parents = new Set(anchors.map((r) => r.parentId));
  for (const { templateKey, parentTemplateKey, ...node } of additions) {
    const parentId = parentTemplateKey ? keys.get(parentTemplateKey) : null;
    if (parentId === undefined) {
      skipped.push(templateKey);
      continue;
    }
    let matches: Existing[];
    if (node.type === "directory") {
      matches = rows.filter(
        (r) =>
          r.type === "directory" &&
          (anchors.length ? parents.has(r.id) : r.parentId === null && r.name === node.name),
      );
      if (anchors.length && (parents.size !== 1 || matches.length !== 1)) {
        skipped.push(templateKey);
        continue;
      }
    } else if (node.routeKey) matches = rows.filter((r) => r.routeKey === node.routeKey);
    else
      matches = rows.filter(
        (r) =>
          r.type === "button" &&
          r.permissionCode === node.permissionCode &&
          r.parentId === parentId,
      );
    const existing = matches[0];
    if (
      matches.length > 1 ||
      (existing &&
        (existing.type !== node.type ||
          existing.parentId !== parentId ||
          existing.permissionCode !== node.permissionCode))
    ) {
      skipped.push(templateKey);
      continue;
    }
    const id =
      existing?.id ??
      (await executor.insertMenu({ ...node, organizationId, parentId, path: null }));
    keys.set(templateKey, id);
  }
  return skipped;
}
export async function backfillPrintMenus(tx: AppDbTransaction): Promise<void> {
  const executor = createMenuTemplateExecutor(tx);
  const orgs = await tx
    .select({ id: organizations.id })
    .from(organizations)
    .orderBy(organizations.id)
    .for("update");
  for (const org of orgs) {
    const rows = await tx.select().from(menus).where(eq(menus.organizationId, org.id));
    const skipped = await fillOrganizationPrintMenus(org.id, rows, executor);
    if (skipped.length) Logger.warn({ organizationId: org.id, skipped }, "BackfillPrintMenus");
  }
}
