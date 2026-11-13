import {
  isPersonalCalendarDate,
  isPersonalCategoryForKind,
  parsePersonalAmount,
} from "@xpense/shared";
import { z } from "zod";

const fields = {
  amount: z.string().refine((value) => {
    try {
      parsePersonalAmount(value);
      return true;
    } catch {
      return false;
    }
  }, "请输入有效正金额，最多两位小数"),
  occurredOn: z.string().refine(isPersonalCalendarDate, "请选择有效日期"),
  note: z.string().trim().max(500, "备注最多 500 字"),
};
export const personalRefundFormSchema = z.object(fields);
export const personalEntryFormSchema = z
  .object({ ...fields, kind: z.enum(["income", "expense"]), categoryKey: z.string() })
  .refine((v) => isPersonalCategoryForKind(v.kind, v.categoryKey), {
    message: "请选择对应分类",
    path: ["categoryKey"],
  });
export function personalAmountText(minor: number): string {
  const amount = BigInt(minor);
  return `${amount / 100n}.${String(amount % 100n).padStart(2, "0")}`;
}
