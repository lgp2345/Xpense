import { localDateAt, localMidnight, type PeriodWindow } from "./period.rules.js";
export type DailyShare = {
  ordinal: number;
  localDate: string;
  beijingDate: string;
  amountFen: bigint;
};

export function allocateReceipt(paidFen: bigint, periods: readonly PeriodWindow[]): DailyShare[] {
  const monthly = paidFen / BigInt(periods.length);
  return periods.flatMap((period, index) => {
    const amount = index === periods.length - 1 ? paidFen - monthly * BigInt(index) : monthly;
    const start = Temporal.PlainDate.from(period.localStart);
    const days = start.until(period.localEnd).days;
    const daily = amount / BigInt(days);
    return Array.from({ length: days }, (_, i) => {
      const localDate = start.add({ days: i }).toString();
      return {
        ordinal: period.ordinal,
        localDate,
        beijingDate: localDateAt(localMidnight(localDate, period.timezone), "Asia/Shanghai"),
        amountFen: i === days - 1 ? amount - daily * BigInt(i) : daily,
      };
    });
  });
}
