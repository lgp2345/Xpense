import type { AuthContext } from "../../common/auth/auth-context.js";

type Candidate = {
  id: string;
  organizationId: string;
  propertyId: string | null;
  enabled: boolean;
  published: number;
  isDefault: boolean;
};
export function available<T extends Candidate>(
  rows: T[],
  org: string,
  property: string,
  hidden: string[],
) {
  const matches = rows.filter(
    (t) =>
      t.organizationId === org &&
      t.enabled &&
      t.published > 0 &&
      (t.propertyId === property || (t.propertyId === null && !hidden.includes(t.id))),
  );
  const first =
    matches.find((t) => t.propertyId && t.isDefault) ?? matches.find((t) => t.isDefault);
  return matches
    .map((t) => ({ ...t, isDefault: t === first }))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
}
export function canManage(
  auth: Pick<AuthContext, "isSuperAdmin" | "permissions">,
  property: string | null,
) {
  return (
    auth.isSuperAdmin ||
    (property
      ? auth.permissions.includes("rental_properties:read") &&
        auth.permissions.includes("print_templates:property")
      : auth.permissions.includes("print_templates:organization"))
  );
}
