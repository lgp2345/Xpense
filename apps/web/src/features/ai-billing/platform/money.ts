import { z } from "zod";
import { integer } from "../billing-form";
export function moneyText(value: string | null) {
  if (value === null) return "—";
  const absolute = value.replace(/^-/, "").padStart(3, "0");
  return `${value.startsWith("-") ? "-" : ""}${absolute.slice(0, -2)}.${absolute.slice(-2)}`;
}
export const amountFen = z
  .string()
  .regex(/^(0|[1-9]\d{0,16})(?:\.\d{1,2})?$/, "请填写非负金额，最多两位小数")
  .transform((value) => {
    const [whole, part = ""] = value.split(".");
    return String(BigInt(whole ?? "0") * 100n + BigInt(part.padEnd(2, "0")));
  })
  .pipe(integer);
export const months = z
  .string()
  .regex(/^[1-9]\d{0,2}$/, "请填写 1 至 120 的整数")
  .transform(Number)
  .pipe(z.number().max(120, "最多 120 个月"));
export function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
}
export const businessDate = z.iso
  .date("请填写日期")
  .refine((v) => v <= today(), "日期不得晚于北京当日");
