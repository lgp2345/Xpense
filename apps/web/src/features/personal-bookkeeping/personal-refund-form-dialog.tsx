import { useForm } from "@tanstack/react-form";
import {
  formatMinorMoney,
  PERSONAL_CATEGORIES,
  type PersonalEntry,
  parsePersonalAmount,
  personalToday,
} from "@xpense/shared";
import { useState } from "react";
import { DatePickerInput } from "@/components/date-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError } from "@/services/api-client";
import type { PersonalBookkeepingApi } from "@/services/personal-bookkeeping-api";
import { personalAmountText, personalRefundFormSchema } from "./personal-entry-form-schema";
export function PersonalRefundFormDialog({
  originalEntry,
  refund,
  open,
  onOpenChange,
  api,
  onSaved,
  isCurrent,
  onRefresh,
}: {
  originalEntry: PersonalEntry;
  refund: PersonalEntry | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  api: PersonalBookkeepingApi;
  onSaved: () => Promise<void>;
  isCurrent: () => boolean;
  onRefresh: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const allowance = (originalEntry.refundableMinor ?? 0) + (refund?.amountMinor ?? 0);
  const form = useForm({
    defaultValues: {
      amount: refund ? personalAmountText(refund.amountMinor) : "",
      occurredOn: refund?.occurredOn ?? personalToday(new Date()),
      note: refund?.note ?? "",
    },
    validators: { onSubmit: personalRefundFormSchema },
    onSubmit: async ({ value }) => {
      if (busy || !isCurrent()) return;
      setError("");
      const parsed = personalRefundFormSchema.parse(value);
      const amountMinor = parsePersonalAmount(parsed.amount);
      if (!refund && amountMinor > allowance) {
        setError("退款金额超过可退金额，请更正金额或刷新额度");
        return;
      }
      setBusy(true);
      try {
        const input = {
          kind: "refund" as const,
          amountMinor,
          occurredOn: parsed.occurredOn,
          note: parsed.note || null,
        };
        if (refund) await api.update({ ...input, id: refund.id });
        else await api.create({ ...input, originalEntryId: originalEntry.id });
        if (isCurrent()) {
          await onSaved();
          if (isCurrent()) onOpenChange(false);
        }
      } catch (e) {
        if (isCurrent())
          setError(e instanceof ApiError ? e.message : "保存失败，请稍后重试，填写内容已保留");
      } finally {
        setBusy(false);
      }
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!busy) onOpenChange(v);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{refund ? "更正退款" : "登记退款"}</DialogTitle>
          <DialogDescription>
            退款归入实际到账月份，分类继承原消费。{refund ? "更正额度以保存时的最新记录为准。" : ""}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-2 gap-2 rounded-md bg-muted p-3 text-sm">
          <dt>原消费</dt>
          <dd className="text-right tabular-nums">
            {formatMinorMoney(originalEntry.amountMinor, "CNY")}
          </dd>
          <dt>已退</dt>
          <dd className="text-right tabular-nums">
            {formatMinorMoney(originalEntry.refundedMinor ?? 0, "CNY")}
          </dd>
          <dt>{refund ? "参考更正额度" : "可退"}</dt>
          <dd className="text-right tabular-nums">{formatMinorMoney(allowance, "CNY")}</dd>
          <dt>分类</dt>
          <dd className="text-right">
            {PERSONAL_CATEGORIES.find((c) => c.key === originalEntry.categoryKey)?.label}
          </dd>
        </dl>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Field name="amount">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="refund-amount">退款金额（元）</FieldLabel>
                <Input
                  id="refund-amount"
                  inputMode="decimal"
                  className="text-base tabular-nums sm:text-sm"
                  value={field.state.value}
                  disabled={busy}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
                <FieldError errors={field.state.meta.errors} />
              </Field>
            )}
          </form.Field>
          <form.Field name="occurredOn">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="refund-date">到账日期</FieldLabel>
                <DatePickerInput
                  id="refund-date"
                  value={field.state.value}
                  disabled={busy}
                  onChange={(v) => field.handleChange(v ?? "")}
                />
                <FieldError errors={field.state.meta.errors} />
              </Field>
            )}
          </form.Field>
          <form.Field name="note">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="refund-note">备注</FieldLabel>
                <Textarea
                  id="refund-note"
                  className="text-base sm:text-sm"
                  value={field.state.value}
                  disabled={busy}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
                <FieldError errors={field.state.meta.errors} />
              </Field>
            )}
          </form.Field>
          {error ? (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
              <Button variant="outline" onClick={onRefresh}>
                刷新可退额度
              </Button>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button type="submit" disabled={busy} focusableWhenDisabled>
                    {busy ? "保存中…" : "保存退款"}
                  </Button>
                }
              />
              {busy ? <TooltipContent>正在保存，请稍候</TooltipContent> : null}
            </Tooltip>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
