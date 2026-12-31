import { useForm, useStore } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useId, useRef, useState } from "react";
import { z } from "zod";
import { DatePickerInput } from "@/components/date-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/toast";
import { billingIdentity, refreshBilling } from "@/services/ai-billing-query";
import { ApiError } from "@/services/api-error";
import type { WebSessionDependency } from "@/services/web-session";

export type Values = Record<string, string>;
export type BillingField = {
  name: string;
  label: string;
  type?: "date" | "integer" | "decimal" | "check";
  options?: Values;
  placeholder?: string;
};
export const integer = z
  .string()
  .regex(/^(0|[1-9]\d{0,18})$/, "请输入非负整数，不含前导零")
  .refine((v) => !/^\d+$/.test(v) || BigInt(v) <= 9223372036854775807n, "超出允许范围");
export const remark = z.string().trim().max(1000, "最多 1000 字").optional();
export const reason = z.string().trim().min(1, "请填写原因").max(1000, "最多 1000 字");
export const noteField = { name: "remark", label: "备注（选填）" };
export type Action = Parameters<typeof refreshBilling>[2];
type Props<T> = {
  session: WebSessionDependency;
  title: string;
  description: ReactNode;
  action: Action;
  initial: Values;
  fields: BillingField[] | ((v: Values) => BillingField[]);
  schema: z.ZodType<T>;
  onClose: () => void;
  submit: (data: T, requestId: string) => Promise<unknown>;
  label?: string;
  direct?: boolean;
  children?: (draft: Values) => ReactNode;
};
export function BillingForm<T>({
  session,
  title,
  description,
  fields,
  initial,
  onClose,
  submit,
  schema,
  action,
  children,
  label = "核对信息",
  direct,
}: Props<T>) {
  const client = useQueryClient(),
    id = useId();
  const identity = billingIdentity(session.authStore.getState());
  const [review, setReview] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [conflict, setConflict] = useState(false),
    [issues, setIssues] = useState<Values>({});
  const operation = useRef<{ signature: string; requestId: string } | undefined>(undefined);
  const lock = useRef(false);
  const content = useRef<HTMLDivElement>(null);
  const form = useForm({
    defaultValues: initial,
    onSubmit: async ({ value }) => {
      if (lock.current || conflict) return;
      const parsed = schema.safeParse(value);
      if (!parsed.success) {
        const failures: Values = {};
        for (const issue of parsed.error.issues)
          failures[String(issue.path[0] ?? "")] ??= issue.message;
        setIssues(failures);
        setError(failures[""] ?? "");
        return;
      }
      setIssues({});
      setError("");
      if (!direct && !review) {
        setReview(true);
        return;
      }
      const signature = JSON.stringify(parsed.data);
      if (operation.current?.signature !== signature)
        operation.current = { signature, requestId: crypto.randomUUID() };
      lock.current = true;
      setBusy(true);
      try {
        await submit(parsed.data, operation.current.requestId);
        if (!direct) {
          await refreshBilling(client, identity, action);
          toast.success(`${title}成功`);
          onClose();
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          setConflict(true);
          setError("数据已变更，已刷新列表。请关闭后重新核对再提交。");
          void refreshBilling(client, identity, action);
        } else
          setError(
            err instanceof ApiError && err.status === 400
              ? err.message
              : "提交失败，请核对后重试。",
          );
        setReview(false);
      } finally {
        setBusy(false);
        lock.current = false;
      }
    },
  });
  const draft = useStore(form.store, (s) => s.values);
  const items = typeof fields === "function" ? fields(draft) : fields;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto"
        ref={content}
        initialFocus={() => {
          // 弹窗打开期间，保留用户已经选中的输入框。
          const active = document.activeElement;
          return active instanceof HTMLElement && content.current?.contains(active) ? active : true;
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          {review ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-md border p-3 tabular-nums">
              {items.map(({ name, label, options, type }) => (
                <div key={name} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="break-all">
                    {type === "check"
                      ? draft[name] === "yes"
                        ? "是"
                        : "否"
                      : (options?.[draft[name] ?? ""] ?? (draft[name] || "—"))}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map(({ name, label, options, type, placeholder }) => {
                const props = {
                  id: id + name,
                  "aria-invalid": !!issues[name],
                  "aria-describedby": issues[name] ? `${id + name}-error` : undefined,
                };
                const value = draft[name] ?? "";
                const change = (next: string) => {
                  form.setFieldValue(name, next);
                  setIssues((current) => ({ ...current, [name]: "" }));
                };
                return (
                  <Field key={name}>
                    {type === "check" ? (
                      <FieldLabel htmlFor={id + name}>
                        <Checkbox
                          {...props}
                          checked={value === "yes"}
                          onCheckedChange={(checked) => change(checked ? "yes" : "no")}
                        />
                        {label}
                      </FieldLabel>
                    ) : (
                      <>
                        <FieldLabel htmlFor={id + name}>{label}</FieldLabel>
                        {options ? (
                          <Select value={value} onValueChange={change}>
                            <SelectTrigger {...props} className="w-full">
                              <SelectValue placeholder="请选择" />
                            </SelectTrigger>
                            <SelectContent>
                              {Object.entries(options).map(([key, text]) => (
                                <SelectItem key={key} value={key}>
                                  {text}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : type === "date" ? (
                          <DatePickerInput
                            {...props}
                            value={value}
                            onChange={(date) => change(date ?? "")}
                          />
                        ) : (
                          <Input
                            {...props}
                            value={value}
                            placeholder={placeholder}
                            inputMode={
                              type === "integer"
                                ? "numeric"
                                : type === "decimal"
                                  ? "decimal"
                                  : undefined
                            }
                            onChange={(e) => change(e.target.value)}
                          />
                        )}
                      </>
                    )}
                    {issues[name] && (
                      <p
                        className="text-xs text-destructive"
                        role="alert"
                        id={`${id + name}-error`}
                      >
                        {issues[name]}
                      </p>
                    )}
                  </Field>
                );
              })}
            </div>
          )}
          {children?.(draft)}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {busy ? (
              <p role="status">正在提交…</p>
            ) : (
              <>
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => (review ? setReview(false) : onClose())}
                >
                  {review ? "返回修改" : "关闭"}
                </Button>
                {!conflict && <Button type="submit">{review ? "确认提交" : label}</Button>}
              </>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
