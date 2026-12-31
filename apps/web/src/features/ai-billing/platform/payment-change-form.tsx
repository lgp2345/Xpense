import { z } from "zod";
import type { Payment, PaymentEvent } from "@/services/ai-billing-types";
import type { WebSessionDependency } from "@/services/web-session";
import { BillingForm, reason } from "../billing-form";
import { amountFen, businessDate, moneyText, today } from "./money";
export const labels = {
  receipt: "收款",
  "correct-receipt": "更正收款",
  refund: "登记退款",
  "correct-refund": "更正退款",
};
export function PaymentChangeForm({
  session,
  row,
  source,
  onClose,
}: {
  session: WebSessionDependency;
  row: Payment;
  source?: PaymentEvent;
  onClose: () => void;
}) {
  const kind = source
    ? source.kind === "receipt"
      ? "correct-receipt"
      : "correct-refund"
    : "refund";
  const effective =
    source && row.history.findLast((e) => e.originalEventId === source.id || e.id === source.id);
  const receipt = kind === "correct-receipt";
  const max = BigInt(row.refundableFen) + BigInt(effective?.amountFen ?? "0");
  const schema = z.object({
    amountFen: amountFen.refine(
      (v) =>
        receipt
          ? BigInt(v) >= BigInt(row.refundedFen) && BigInt(v) <= BigInt(row.dueFen)
          : BigInt(v) <= max && (kind !== "refund" || v !== "0"),
      receipt ? "实收须介于累计净退与应收之间" : "请核对退款金额与剩余可退金额",
    ),
    businessDate,
    reason,
    serviceEnd: receipt ? z.undefined().optional() : z.iso.date("请选择截止日"),
  });
  return (
    <BillingForm
      session={session}
      onClose={onClose}
      action="payment"
      title={labels[kind]}
      description={`${row.name} · 仅登记线下交易，不划转资金。可退 ${moneyText(row.refundableFen)} 元。${receipt ? "更正实收将重算历史收入，不改变服务时间。" : "截止日含当天，之后服务终止。保留已发生用量和成本。"}`}
      schema={schema}
      initial={{
        amountFen: effective ? moneyText(effective.amountFen) : "",
        businessDate: effective?.businessDate ?? today(),
        reason: "",
        ...(receipt ? {} : { serviceEnd: effective?.serviceEnd ?? "" }),
      }}
      fields={[
        { name: "amountFen", label: "金额（元）", type: "decimal" },
        { name: "businessDate", label: receipt ? "收款日" : "退款日", type: "date" },
        ...(receipt
          ? []
          : [{ name: "serviceEnd", label: "服务截止日（含）", type: "date" as const }]),
        { name: "reason", label: "原因" },
      ]}
      submit={(data, requestId) =>
        session.aiBillingApi.changePayment(kind, {
          ...data,
          requestId,
          organizationId: row.organizationId,
          subscriptionId: row.subscriptionId,
          expectedVersion: row.version,
          originalEventId: source?.id,
        })
      }
    />
  );
}
