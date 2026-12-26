import type { PrintTemplateRow } from "../../../db/schema.js";

type Ranked = Pick<PrintTemplateRow, "organizationId" | "isDefault" | "id" | "sortOrder">;
export function rankTemplates(a: Ranked, b: Ranked) {
  return (
    Number(b.isDefault) - Number(a.isDefault) ||
    Number(a.organizationId === null) - Number(b.organizationId === null) ||
    a.sortOrder - b.sortOrder ||
    a.id.localeCompare(b.id)
  );
}
