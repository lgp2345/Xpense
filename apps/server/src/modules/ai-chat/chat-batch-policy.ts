import { BadRequestException } from "@nestjs/common";
export function batchPolicy(action: string, count: number, notesOnly = false) {
  const limit =
    action === "space.create"
      ? ([200, 20] as const)
      : action === "bill.period"
        ? ([500, 50] as const)
        : action === "contract.draft"
          ? ([50, 10] as const)
          : notesOnly && ["space.update", "property.update"].includes(action)
            ? ([1000, 100] as const)
            : null;
  if (!limit || count < 1 || count > limit[0])
    throw new BadRequestException("操作不支持批量确认或数量超过限制");
  return limit[1];
}
