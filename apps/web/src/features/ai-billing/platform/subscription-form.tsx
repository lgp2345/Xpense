import { z } from "zod";
import type { Subscription } from "@/services/ai-billing-types";
import type { WebSessionDependency } from "@/services/web-session";
import { BillingForm, integer, noteField, remark } from "../billing-form";
import { amountFen, businessDate, moneyText, months, today } from "./money";

export type ServiceProps = {
  row: Subscription;
  session: WebSessionDependency;
  onClose: () => void;
};
export function SubscriptionForm({ row, session, onClose }: ServiceProps) {
  const open = row.status === "unopened";
  const schema = z
    .object({
      months,
      startLocalDate: z.iso.date("请填写服务起始日"),
      rentFen: amountFen,
      monthTokens: integer,
      paidFen: amountFen,
      paidOn: businessDate,
      remark,
    })
    .superRefine((v, ctx) => {
      const due = BigInt(v.rentFen) * BigInt(v.months);
      if (due > 9223372036854775807n)
        ctx.addIssue({ code: "custom", path: ["rentFen"], message: "应收超过允许范围" });
      if (BigInt(v.paidFen) > due)
        ctx.addIssue({ code: "custom", path: ["paidFen"], message: "实收不得超过应收" });
      if (open && v.startLocalDate > row.nextStart)
        ctx.addIssue({
          code: "custom",
          path: ["startLocalDate"],
          message: "开通日不能晚于组织当日",
        });
    });
  return (
    <BillingForm
      session={session}
      title={`${open ? "开通" : "续费"} · ${row.organizationName}`}
      description={`仅登记线下收款，金额为人民币。服务按 ${row.timezone} 计算。${open ? "" : `当前月租 ${moneyText(row.rentFen)} 元，月额度 ${row.monthTokens}。新约自 ${row.nextStart} 生效。`}`}
      action="purchase"
      onClose={onClose}
      schema={schema}
      initial={{
        months: "1",
        startLocalDate: row.nextStart,
        rentFen: row.rentFen === null ? "" : moneyText(row.rentFen),
        paidFen: "",
        monthTokens: row.monthTokens ?? "",
        paidOn: today(),
        remark: "",
      }}
      fields={[
        ...(open ? [{ name: "startLocalDate", label: "开通日期", type: "date" as const }] : []),
        { name: "months", label: "购买月数", type: "integer" },
        { name: "rentFen", label: "月租（元）", type: "decimal" },
        { name: "monthTokens", label: "月额度（Token）", type: "integer" },
        { name: "paidFen", label: "线下实收（元）", type: "decimal" },
        { name: "paidOn", label: "收款日期", type: "date" },
        noteField,
      ]}
      submit={(data, requestId) =>
        session.aiBillingApi.purchase({
          ...data,
          organizationId: row.organizationId,
          expectedVersion: row.version,
          mode: open ? "open" : "renew",
          requestId,
        })
      }
    >
      {(v) => {
        const rent = amountFen.safeParse(v.rentFen),
          length = months.safeParse(v.months),
          paid = amountFen.safeParse(v.paidFen);
        if (!rent.success || !length.success) return null;
        const due = BigInt(rent.data) * BigInt(length.data);
        return (
          <p className="tabular-nums">
            应收 {moneyText(String(due))} 元 · 优惠{" "}
            {paid.success ? moneyText(String(due - BigInt(paid.data))) : "—"} 元
          </p>
        );
      }}
    </BillingForm>
  );
}
