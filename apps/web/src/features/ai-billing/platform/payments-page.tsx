import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Payment, PaymentEvent } from "@/services/ai-billing-types";
import { BillingList, BillingTable, type Column, type ListProps } from "../billing-list";
import { quotaSearch } from "../billing-search";
import { moneyText } from "./money";
import { labels, PaymentChangeForm } from "./payment-change-form";
import { organizationField } from "./report-fields";
export function PaymentsPage(props: ListProps<ReturnType<typeof quotaSearch>>) {
  const [active, setActive] = useState<{
    row: Payment;
    history?: boolean;
    source?: PaymentEvent;
  }>();
  const row = active?.row;
  const columns: Column<Payment>[] = [
    ["组织", (r) => r.name],
    ["订阅期间", (r) => `${r.start} 至 ${r.end}`],
    ["应收", (r) => moneyText(r.dueFen)],
    ["实收", (r) => moneyText(r.paidFen)],
    ["优惠", (r) => moneyText(r.discountFen)],
    ["收款日", (r) => r.paidOn],
    ["退款状态", (r) => r.status],
    ["累计净退", (r) => moneyText(r.refundedFen)],
    ["剩余可退", (r) => moneyText(r.refundableFen)],
    ["服务结束日（不含）", (r) => r.effectiveEnd],
    [
      "操作",
      (r) => (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setActive({ row: r, history: true })}>
            凭证记录
          </Button>
          {r.refundableFen !== "0" && (
            <Button variant="outline" size="sm" onClick={() => setActive({ row: r })}>
              登记退款
            </Button>
          )}
        </div>
      ),
    ],
  ];
  return (
    <>
      <BillingList
        {...props}
        platform
        title="收费记录"
        note="金额单位为人民币元。订阅期间不含结束日，收退款仅登记线下交易。"
        resource="payments"
        load={props.session.aiBillingApi.payments}
        columns={columns}
        fields={[organizationField]}
        parse={quotaSearch}
      />
      {row &&
        (active?.history ? (
          <Dialog
            open
            onOpenChange={(open) => {
              if (!open) setActive(undefined);
            }}
          >
            <DialogContent className="max-h-[85dvh] overflow-auto sm:max-w-5xl">
              <DialogTitle>{row.name} · 凭证记录</DialogTitle>
              <DialogDescription>
                订阅单 {row.subscriptionId}，更正后原凭证仍保留。
              </DialogDescription>
              <BillingTable
                rows={row.history}
                columns={[
                  ["凭证", (e) => `#${row.history.indexOf(e) + 1} ${labels[e.kind]}`],
                  [
                    "原凭证",
                    (e) =>
                      e.originalEventId
                        ? `#${row.history.findIndex((x) => x.id === e.originalEventId) + 1}`
                        : "—",
                  ],
                  ["金额", (e) => moneyText(e.amountFen)],
                  ["业务日", (e) => e.businessDate],
                  ["截止日", (e) => e.serviceEnd ?? "—"],
                  ["原因", (e) => e.reason || "—"],
                  [
                    "操作",
                    (e) =>
                      !e.originalEventId && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setActive({ row, source: e })}
                        >
                          {e.kind === "receipt" ? "更正收款" : "更正退款"}
                        </Button>
                      ),
                  ],
                  ["操作人", (e) => e.actorId],
                  ["登记时间", (e) => e.createdAt],
                ]}
              />
            </DialogContent>
          </Dialog>
        ) : (
          <PaymentChangeForm
            session={props.session}
            row={row}
            source={active?.source}
            onClose={() => setActive(undefined)}
          />
        ))}
    </>
  );
}
