import { useForm } from "@tanstack/react-form";
import {
  isPersonalCategoryForKind,
  PERSONAL_CATEGORIES,
  type PersonalCategoryKey,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError } from "@/services/api-client";
import type { PersonalBookkeepingApi } from "@/services/personal-bookkeeping-api";
import { personalAmountText, personalEntryFormSchema } from "./personal-entry-form-schema";
export type PersonalEntryDialogProps = {
  entry: PersonalEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: PersonalBookkeepingApi;
  onSaved: () => Promise<void>;
  isCurrent: () => boolean;
};
export function PersonalEntryFormDialog({
  entry,
  open,
  onOpenChange,
  api,
  onSaved,
  isCurrent,
}: PersonalEntryDialogProps) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const protectedExpense = (entry?.refundedMinor ?? 0) > 0;
  const form = useForm({
    defaultValues: {
      kind: entry?.kind === "income" ? ("income" as const) : ("expense" as const),
      categoryKey: entry?.categoryKey ?? "",
      amount: entry ? personalAmountText(entry.amountMinor) : "",
      occurredOn: entry?.occurredOn ?? personalToday(new Date()),
      note: entry?.note ?? "",
    },
    validators: { onSubmit: personalEntryFormSchema },
    onSubmit: async ({ value }) => {
      if (busy || !isCurrent()) return;
      setBusy(true);
      setError("");
      try {
        const parsed = personalEntryFormSchema.parse(value);
        const input = {
          kind: parsed.kind,
          categoryKey: parsed.categoryKey as PersonalCategoryKey,
          amountMinor: parsePersonalAmount(parsed.amount),
          occurredOn: parsed.occurredOn,
          note: parsed.note || null,
        };
        if (entry) await api.update({ ...input, id: entry.id });
        else await api.create(input);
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
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{entry ? "编辑收支" : "记一笔"}</DialogTitle>
          <DialogDescription>仅本人可见，币种为人民币。</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Field name="kind">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="form-kind">类型</FieldLabel>
                <Select
                  value={field.state.value}
                  disabled={busy || protectedExpense}
                  onValueChange={(value) => {
                    const kind = value as "income" | "expense";
                    field.handleChange(kind);
                    if (!isPersonalCategoryForKind(kind, form.getFieldValue("categoryKey")))
                      form.setFieldValue("categoryKey", "");
                  }}
                >
                  <SelectTrigger id="form-kind" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="expense">支出</SelectItem>
                    <SelectItem value="income">收入</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.values.kind}>
            {(kind) => (
              <form.Field name="categoryKey">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor="form-category">分类</FieldLabel>
                    <Select
                      value={field.state.value}
                      disabled={busy || protectedExpense}
                      onValueChange={field.handleChange}
                    >
                      <SelectTrigger id="form-category" className="w-full">
                        <SelectValue placeholder="请选择分类" />
                      </SelectTrigger>
                      <SelectContent>
                        {PERSONAL_CATEGORIES.filter((c) => c.kind === kind).map((c) => (
                          <SelectItem key={c.key} value={c.key}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError errors={field.state.meta.errors} />
                  </Field>
                )}
              </form.Field>
            )}
          </form.Subscribe>
          {protectedExpense ? (
            <p className="text-xs text-muted-foreground">
              存在有效退款，不能修改类型或分类；金额不能低于已退款总额。
            </p>
          ) : null}
          <form.Field name="amount">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="form-amount">金额（元）</FieldLabel>
                <Input
                  id="form-amount"
                  className="text-base tabular-nums sm:text-sm"
                  inputMode="decimal"
                  autoComplete="off"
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
                <FieldLabel htmlFor="form-date">日期</FieldLabel>
                <DatePickerInput
                  id="form-date"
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
                <FieldLabel htmlFor="form-note">备注</FieldLabel>
                <Textarea
                  id="form-note"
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
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              取消
            </Button>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button type="submit" disabled={busy} focusableWhenDisabled>
                    {busy ? "保存中…" : "保存"}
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
