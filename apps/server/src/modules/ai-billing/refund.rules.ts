import { BadRequestException } from "@nestjs/common";
import { allocateReceipt, type DailyShare } from "./allocation.rules.js";
import type { PaymentRow } from "./payment.repository.js";
import type { PeriodWindow } from "./period.rules.js";

type Entry = Pick<
  PaymentRow,
  "id" | "originalEventId" | "amountFen" | "kind" | "businessDate" | "serviceEnd"
>;

/** 更正沿用最初凭证的位置。同日多笔按原登记顺序冲减。 */
export function paymentBalance(history: readonly Entry[]) {
  const effective = new Map<string, Entry>();
  for (const event of history) {
    const key = event.originalEventId ?? event.id;
    if (event.originalEventId) {
      const previous = effective.get(key);
      if (
        !previous ||
        event.kind !== (previous.serviceEnd === null ? "correct-receipt" : "correct-refund")
      )
        throw new BadRequestException("更正原记录无效");
    }
    effective.set(key, event);
  }
  const [receipt, ...refunds] = effective.values();
  if (!receipt || receipt.serviceEnd !== null) throw new BadRequestException("缺少原收款");
  const paidFen = receipt.amountFen;
  const refundedFen = refunds.reduce((sum, r) => sum + r.amountFen, 0n);
  if (refundedFen > paidFen) throw new BadRequestException("累计退款不能超过实收");
  const refundableFen = paidFen - refundedFen;
  return {
    paidFen,
    refundedFen,
    refundableFen,
    paidOn: receipt.businessDate,
    refunds: refunds.sort((a, b) => a.businessDate.localeCompare(b.businessDate)),
    status: refundedFen === 0n ? "未退款" : refundableFen === 0n ? "已全额退款" : "部分退款",
  };
}

export function rebuildRevenue(periods: readonly PeriodWindow[], history: readonly Entry[]) {
  const balance = paymentBalance(history);
  const monthly = balance.paidFen / BigInt(periods.length);
  const periodFen = periods.map((_, i) =>
    i === periods.length - 1 ? balance.paidFen - monthly * BigInt(i) : monthly,
  );
  const adjustments = new Map<string, bigint>();
  let adjustmentFen = 0n;
  let end = periods.at(-1)?.localEnd;
  if (!end) throw new BadRequestException("缺少账期");
  for (const refund of balance.refunds) {
    const cutoff = Temporal.PlainDate.from(String(refund.serviceEnd)).add({ days: 1 }).toString();
    if (cutoff > end || cutoff < (periods[0]?.localStart ?? ""))
      throw new BadRequestException("退款截止日超出有效服务范围");
    end = cutoff;
    let left = refund.amountFen;
    for (let i = periods.length - 1; i >= 0 && left > 0n; i--) {
      const period = periods[i];
      if (!period || period.localEnd <= refund.businessDate) break;
      const available = periodFen[i] ?? 0n;
      const used = available < left ? available : left;
      periodFen[i] = available - used;
      left -= used;
    }
    if (left > 0n) {
      adjustments.set(refund.businessDate, (adjustments.get(refund.businessDate) ?? 0n) - left);
      adjustmentFen -= left;
    }
  }
  const shares: DailyShare[] = periods.flatMap((period, i) =>
    allocateReceipt(periodFen[i] ?? 0n, [period]),
  );
  for (const [date, amountFen] of adjustments)
    shares.push({ ordinal: 0, localDate: date, beijingDate: date, amountFen });
  return { ...balance, end, shares, periodFen, adjustmentFen };
}
