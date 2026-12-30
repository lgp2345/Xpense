import {
  type ChatTaskPreview,
  formatMinorMoney,
  PERSONAL_CATEGORIES,
  parsePersonalAmount,
} from "@xpense/shared";
import { useContext, useState } from "react";
import { DatePickerInput } from "@/components/date-picker";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AiChatApi } from "@/services/ai-chat-api";
import { ApiError } from "@/services/api-client";
import { personalAmountText } from "../personal-bookkeeping/personal-entry-form-schema";
import { AssetPreview, assetNames } from "./asset-preview";
import { Entitlement } from "./use-chat-entitlement";

type EntryEdit = { occurredOn: string; categoryKey: string; invalidDate?: boolean };
type Props = {
  task: ChatTaskPreview;
  api: Pick<AiChatApi["tasks"], "confirm" | "update" | "restore">;
  onChange: () => void;
};
const names = {
  ...assetNames,
  "entry.create": "新增个人流水",
  "entry.update": "修改个人流水",
  "entry.delete": "删除个人流水",
  "contract.create": "合同草稿",
};
const kinds: Record<string, string> = { income: "收入", expense: "支出", refund: "退款" };
export function OperationPreview({ task, api, onChange }: Props) {
  const { blocked } = useContext(Entitlement);
  const [checked, setChecked] = useState(false),
    [editing, setEditing] = useState<EntryEdit | null>(null),
    [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [unknown, setUnknown] = useState(false);
  const { id, revision, values, action, status } = task;
  const amount = typeof values.amountMinor === "number" ? values.amountMinor : undefined;
  const financial =
    action.startsWith("cash.") || action === "settlement.confirm" || action === "bill.void";
  const removing = action.endsWith(".delete");
  const asset = Object.hasOwn(assetNames, action);
  const title = names[action];
  const summary = [
    kinds[String(values.kind)],
    amount === undefined ? "缺少金额" : formatMinorMoney(amount, "CNY"),
    PERSONAL_CATEGORIES.find((c) => c.key === values.categoryKey)?.label,
    values.occurredOn ?? "缺少日期",
    values.note,
  ]
    .filter(Boolean)
    .join(" · ");
  async function submit(
    operation: "confirm" | "update" | "restore",
    patch?: Record<string, unknown>,
  ) {
    if (busy || unknown || (operation === "confirm" && blocked)) return;
    setBusy(true);
    setError("");
    try {
      if (operation === "confirm")
        await api.confirm({ id, revision, requestId: crypto.randomUUID(), selected: [id] });
      else if (operation === "restore") await api.restore(id);
      else await api.update({ id, revision, values: patch ?? {} });
      setChecked(false);
      setEditing(null);
      onChange();
    } catch (e) {
      if (operation === "confirm" && (!(e instanceof ApiError) || !e.status || e.status >= 500)) {
        setUnknown(true);
        setError(
          asset
            ? "执行结果未知，请到租赁管理核实，勿重复提交。"
            : "执行结果未知，请到个人账本核实，勿重复提交。",
        );
      } else setError(e instanceof ApiError ? e.message : "操作失败，请重新核对预览");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="my-2 space-y-2 rounded-lg border bg-card p-3 text-sm">
      <h3 className="font-medium">
        {title} · 第 {revision} 版
      </h3>
      {asset ? <AssetPreview values={values} /> : <p className="break-words">{summary}</p>}
      {values.originalEntryId != null && <p>关联支出 {String(values.originalEntryId)}</p>}
      {action === "entry.update" && (
        <p>
          修改字段{" "}
          {Object.entries(task.origins)
            .filter(([key, origin]) => key !== "id" && origin !== "linked")
            .map(
              ([key]) =>
                ({
                  amountMinor: "金额",
                  occurredOn: "日期",
                  categoryKey: "分类",
                  kind: "类型",
                  note: "备注",
                })[key],
            )
            .join("、")}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {editing ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            // 回车提交时尚未失焦，输入框可能仍显示未经日期控件确认的文本。
            if (data.get("occurredOn") !== editing.occurredOn) {
              setEditing({ ...editing, invalidDate: true });
              return;
            }
            if (values.kind !== "refund") data.set("categoryKey", editing.categoryKey);
            try {
              const patch: Record<string, unknown> = {};
              const text = String(data.get("amount") ?? "");
              if (text && parsePersonalAmount(text) !== amount)
                patch.amountMinor = parsePersonalAmount(text);
              for (const key of ["occurredOn", "note", "categoryKey"]) {
                const v = data.get(key);
                if (v !== null && v !== (values[key] ?? "")) patch[key] = v || null;
              }
              if (!Object.keys(patch).length) {
                setEditing(null);
                return;
              }
              void submit("update", patch);
            } catch {
              setError("请填写正确的金额，最多两位小数");
            }
          }}
        >
          <Input
            name="amount"
            aria-label="金额（元）"
            inputMode="decimal"
            placeholder="金额（元）"
            defaultValue={amount === undefined ? "" : personalAmountText(amount)}
          />
          <DatePickerInput
            name="occurredOn"
            aria-label="记账日期"
            aria-invalid={editing.invalidDate}
            aria-describedby={editing.invalidDate ? `date-error-${id}` : undefined}
            value={editing.occurredOn}
            onChange={(date) =>
              setEditing({ ...editing, occurredOn: date ?? "", invalidDate: false })
            }
            onBlur={() => {
              if (editing.invalidDate) setEditing({ ...editing, invalidDate: false });
            }}
          />
          {editing.invalidDate && (
            <p id={`date-error-${id}`} role="alert" className="text-destructive">
              请填写有效的记账日期
            </p>
          )}
          {values.kind !== "refund" && (
            <Select
              value={editing.categoryKey}
              onValueChange={(categoryKey) => setEditing({ ...editing, categoryKey })}
            >
              <SelectTrigger aria-label="分类" className="w-full">
                <SelectValue placeholder="请选择分类" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">请选择分类</SelectItem>
                {PERSONAL_CATEGORIES.filter((c) => c.kind === values.kind).map((c) => (
                  <SelectItem key={c.key} value={c.key}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Input
            aria-label="备注"
            name="note"
            placeholder="备注"
            defaultValue={String(values.note ?? "")}
          />
          <Button type="submit" size="sm" disabled={busy}>
            更新预览
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>
            取消
          </Button>
        </form>
      ) : status === "completed" ? (
        <>
          <span>已完成</span>
          {action === "entry.update" && (
            <Button variant="link" disabled={busy} onClick={() => void submit("restore")}>
              生成恢复预览
            </Button>
          )}
        </>
      ) : (
        <>
          {status === "draft" && <p>请补齐信息后再确认</p>}
          {status === "pending" && (
            <Label htmlFor={`task-${id}`}>
              <Checkbox
                id={`task-${id}`}
                checked={checked}
                disabled={busy || unknown}
                onCheckedChange={setChecked}
              />
              已核对本项
            </Label>
          )}
          <div className="flex gap-2">
            {asset && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy || unknown}
                onClick={() => {
                  setChecked(false);
                  void submit("update", {});
                }}
              >
                重新预览
              </Button>
            )}
            {!asset && !removing && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy || unknown}
                onClick={() => {
                  setChecked(false);
                  setEditing({
                    occurredOn: String(values.occurredOn ?? ""),
                    categoryKey: String(values.categoryKey ?? ""),
                  });
                }}
              >
                编辑
              </Button>
            )}
            {blocked ? (
              <p role="status" className="text-warning">
                {blocked}
              </p>
            ) : (
              <Button
                size="sm"
                disabled={busy || unknown || !checked || status !== "pending"}
                onClick={() => (removing || financial ? setDialog(true) : void submit("confirm"))}
              >
                确认执行
              </Button>
            )}
          </div>
        </>
      )}
      <AlertDialog open={dialog && !blocked} onOpenChange={setDialog}>
        <AlertDialogContent>
          <AlertDialogTitle>{asset ? `确认${title}？` : "确认删除这条流水？"}</AlertDialogTitle>
          <AlertDialogDescription>
            {financial
              ? "请再次核对目标、金额、币种和操作类型。确认后会修改业务记录。"
              : asset
                ? "将删除已核对的租赁对象，不能通过聊天恢复。"
                : `${summary}。删除后将从个人账本移除，不能通过聊天恢复。`}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void submit("confirm")}>
              {financial ? "确认办理" : "确认删除"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
