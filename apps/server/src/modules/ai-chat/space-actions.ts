import { BadRequestException } from "@nestjs/common";
import type { RentalSpaceType } from "@xpense/shared";
import { z } from "zod";

export const roomsSchema = z.strictObject({
  propertyId: z.uuid(),
  parentId: z.uuid().optional(),
  firstFloor: z.int().min(1).max(999),
  floors: z.int().positive().max(100),
  rooms: z.int().min(1).max(99),
});
export const renumberSchema = z
  .strictObject({
    items: z
      .array(z.strictObject({ id: z.uuid(), code: z.string().trim().min(1).max(120) }))
      .min(1)
      .max(200),
  })
  .refine(
    ({ items }) =>
      new Set(items.map((i) => i.id)).size === items.length &&
      new Set(items.map((i) => i.code)).size === items.length,
  );
type Node = {
  id: string;
  parentId: string | null;
  name: string;
  type: RentalSpaceType;
  code: string | null;
  customTypeName: string | null;
  isRentable: boolean;
  sortOrder: number;
};
export function expandRooms({
  firstFloor,
  floors,
  rooms,
}: Pick<z.output<typeof roomsSchema>, "firstFloor" | "floors" | "rooms">) {
  if (floors * (rooms + 1) > 200) throw new BadRequestException("单次最多新增 200 个空间");
  const result: Node[] = [];
  for (let i = 0; i < floors; i++) {
    const floor = String(firstFloor + i);
    result.push({
      id: floor,
      parentId: null,
      name: `${floor}层`,
      code: floor,
      type: "floor",
      customTypeName: null,
      isRentable: false,
      sortOrder: i,
    });
    for (let n = 1; n <= rooms; n++) {
      const code = floor + String(n).padStart(2, "0");
      result.push({
        id: code,
        parentId: floor,
        name: `${code}室`,
        code,
        type: "room",
        customTypeName: null,
        isRentable: true,
        sortOrder: n,
      });
    }
  }
  return result;
}
export function structure(nodes: Node[]) {
  if (nodes.length > 200) throw new BadRequestException("单次最多复制 200 个空间");
  const result: Node[] = [];
  const seen = new Set<string>();
  for (let depth = 0; depth < 4 && result.length < nodes.length; depth++) {
    const level = nodes.filter(
      (n) => !seen.has(n.id) && (n.parentId === null || seen.has(n.parentId)),
    );
    for (const { id, parentId, name, type, code, customTypeName, isRentable, sortOrder } of level) {
      seen.add(id);
      result.push({ id, parentId, name, type, code, customTypeName, isRentable, sortOrder });
    }
  }
  if (result.length !== nodes.length) throw new BadRequestException("空间层级异常");
  return result;
}
