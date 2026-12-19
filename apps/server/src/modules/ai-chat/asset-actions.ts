import { BadRequestException } from "@nestjs/common";
import {
  type ChatAssetAction,
  type ChatTaskAction,
  chatAssetActions,
  type PermissionKey,
} from "@xpense/shared";
import { z } from "zod";
import { batchCreateSpacesSchema } from "../rental/dto/batch-create-spaces.dto.js";
import { createPropertySchema } from "../rental/dto/create-property.dto.js";
import { createSpaceSchema } from "../rental/dto/create-space.dto.js";
import { createTenantSchema } from "../rental/dto/create-tenant.dto.js";
import { deletePropertySchema } from "../rental/dto/delete-property.dto.js";
import { deleteSpaceSchema } from "../rental/dto/delete-space.dto.js";
import { deleteTenantSchema } from "../rental/dto/delete-tenant.dto.js";
import { moveSpaceSchema } from "../rental/dto/move-space.dto.js";
import { setPropertyStatusSchema } from "../rental/dto/set-property-status.dto.js";
import { setSpaceStatusSchema } from "../rental/dto/set-space-status.dto.js";
import { setTenantStatusSchema } from "../rental/dto/set-tenant-status.dto.js";
import { updatePropertySchema } from "../rental/dto/update-property.dto.js";
import { updateSpaceSchema } from "../rental/dto/update-space.dto.js";
import { updateTenantSchema } from "../rental/dto/update-tenant.dto.js";
import { expandRooms, renumberSchema, roomsSchema } from "./space-actions.js";
export const assetSchemas = {
  "property.create": createPropertySchema,
  "property.update": updatePropertySchema,
  "property.delete": deletePropertySchema,
  "property.status": setPropertyStatusSchema,
  "space.create": createSpaceSchema,
  "space.update": updateSpaceSchema,
  "space.delete": deleteSpaceSchema,
  "space.status": setSpaceStatusSchema,
  "space.move": moveSpaceSchema,
  "tenant.create": createTenantSchema,
  "tenant.update": updateTenantSchema,
  "tenant.delete": deleteTenantSchema,
  "tenant.status": setTenantStatusSchema,
  "property.copy": z.strictObject({ sourceId: z.uuid(), property: createPropertySchema }),
  "space.batch": batchCreateSpacesSchema.refine((v) => v.items.length <= 200),
  "space.rooms": roomsSchema,
  "space.renumber": renumberSchema,
};
const permissions = {
  "property.create": ["rental_properties:create"],
  "property.update": ["rental_properties:update", "rental_properties:read"],
  "property.delete": ["rental_properties:delete", "rental_properties:read"],
  "property.status": ["rental_properties:update", "rental_properties:read"],
  "space.create": ["rental_spaces:create"],
  "space.update": ["rental_spaces:update", "rental_spaces:read"],
  "space.delete": ["rental_spaces:delete", "rental_spaces:read"],
  "space.status": ["rental_spaces:update", "rental_spaces:read"],
  "space.move": ["rental_spaces:update", "rental_spaces:read"],
  "tenant.create": ["rental_tenants:create"],
  "tenant.update": ["rental_tenants:update", "rental_tenants:read"],
  "tenant.delete": ["rental_tenants:delete", "rental_tenants:read"],
  "tenant.status": ["rental_tenants:update", "rental_tenants:read"],
  "space.rooms": ["rental_spaces:create"],
  "space.batch": ["rental_spaces:create"],
  "space.renumber": ["rental_spaces:update", "rental_spaces:read"],
  "property.copy": [
    "rental_properties:read",
    "rental_properties:create",
    "rental_spaces:read",
    "rental_spaces:create",
  ],
} satisfies Record<ChatAssetAction, PermissionKey[]>;
export function allowedAssets(auth: { isSuperAdmin: boolean; permissions: PermissionKey[] }) {
  return chatAssetActions.filter(
    (k) => auth.isSuperAdmin || permissions[k].every((p) => auth.permissions.includes(p)),
  );
}
export function isAsset(action: ChatTaskAction): action is ChatAssetAction {
  return Object.hasOwn(assetSchemas, action);
}
export function assetValues(
  action: ChatAssetAction,
  input: Record<string, unknown>,
): Record<string, unknown> {
  const parsed = assetSchemas[action].safeParse(input);
  if (
    !parsed.success ||
    (action.startsWith("tenant.") &&
      Object.keys(input).some(
        (k) =>
          ![
            "id",
            "type",
            "name",
            "isActive",
            "primaryContactName",
            "primaryContactPhone",
            "phone",
            "email",
          ].includes(k),
      )) ||
    /\d{15,17}[\dXx]/.test(JSON.stringify(input))
  )
    throw new BadRequestException("请核对操作对象和参数，证件信息请在租客表单维护");
  if (action === "space.rooms") expandRooms(roomsSchema.parse(input));
  return parsed.data;
}
