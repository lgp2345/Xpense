import { PERSONAL_CATEGORIES, type PersonalEntryKind } from "./personal-bookkeeping.js";

/** 将元文本精确转为整数分，不进行浮点四舍五入。 */
export function parsePersonalAmount(text: string): number {
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw new RangeError("请输入最多两位小数的正金额");
  const [whole, fraction = ""] = text.split(".") as [string, string?];
  const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (amount < 1n || amount > BigInt(Number.MAX_SAFE_INTEGER))
    throw new RangeError("金额超出支持范围");
  return Number(amount);
}
function daysInMonth(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}
export function isPersonalCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}
export function personalMonthBounds(month: string): { dateFrom: string; dateTo: string } {
  if (!/^\d{4}-\d{2}$/.test(month) || !isPersonalCalendarDate(`${month}-01`))
    throw new RangeError("月份无效");
  const [year, value] = month.split("-").map(Number) as [number, number];
  return { dateFrom: `${month}-01`, dateTo: `${month}-${daysInMonth(year, value)}` };
}
export function personalToday(now: Date): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) =>
    (parts.find((p) => p.type === type) as Intl.DateTimeFormatPart).value;
  return `${part("year").padStart(4, "0")}-${part("month")}-${part("day")}`;
}
export function isPersonalCategoryForKind(kind: PersonalEntryKind, categoryKey: string): boolean {
  return PERSONAL_CATEGORIES.some(
    (c) => c.key === categoryKey && c.kind === (kind === "refund" ? "expense" : kind),
  );
}
