import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { displayTime, tokens } from "@/features/ai-chat/usage-format";
import type { ActionResult, ModelCall } from "@/services/ai-billing-types";
import { BillingList, BillingTable, type Column, type ListProps } from "../billing-list";
import { callSearch } from "../billing-search";
import { CostActionDialog } from "./cost-action-dialog";
import { reasons, reportFields, statuses } from "./report-fields";
import { RetentionForm } from "./retention-form";
export function costText(cost: string | null) {
  return cost === null
    ? "—"
    : cost.includes(".")
      ? cost.replace(/0+$/, "").replace(/\.$/, "")
      : cost;
}
type Props = ListProps<ReturnType<typeof callSearch>>;
export function CallsPage(props: Props) {
  return <CallList key={JSON.stringify(props.search)} {...props} />;
}
function CallList(props: Props) {
  const [selected, setSelected] = useState<ModelCall[]>([]),
    [action, setAction] = useState<{ kind: "recalculate" | "close"; rows: ModelCall[] }>(),
    [result, setResult] = useState<ActionResult>(),
    [settings, setSettings] = useState(false);
  const buttons = (rows: ModelCall[], prefix = "") => (
    <div className="flex gap-1">
      <Button size="sm" variant="outline" onClick={() => setAction({ kind: "recalculate", rows })}>
        {prefix}补算
      </Button>
      <Button size="sm" variant="outline" onClick={() => setAction({ kind: "close", rows })}>
        {prefix}结案
      </Button>
    </div>
  );
  const columns: Column<ModelCall>[] = [
    [
      "选择",
      (r) =>
        r.status === "pending" && (
          <Checkbox
            aria-label={`选择调用 ${r.id}`}
            checked={selected.some((item) => item.id === r.id)}
            onCheckedChange={(checked) =>
              setSelected((list) =>
                checked ? [...list, r] : list.filter((item) => item.id !== r.id),
              )
            }
          />
        ),
    ],
    ["调用时间", (r) => displayTime(r.calledAt)],
    ["归属", (r) => r.organizationName ?? r.organizationId ?? "平台自用"],
    ["厂商", (r) => r.provider],
    ["模型", (r) => r.model],
    ["确认 Token", (r) => tokens(r.tokens)],
    ["核算状态", (r) => statuses[r.status]],
    ["成本（元）", (r) => costText(r.cost)],
    ["原因", (r) => (r.reason ? (reasons[r.reason] ?? r.reason) : "—")],
    ["操作", (r) => (r.status === "pending" ? buttons([r]) : "—")],
    ["价格版本", (r) => r.priceVersionId ?? "—"],
    ["调用编号", (r) => r.id],
  ];
  return (
    <>
      <BillingList
        {...props}
        platform
        dates
        parse={callSearch}
        title="调用明细"
        note="按北京时间筛选。仅待核算调用可补算或结案，未知金额显示为 —。"
        resource="calls"
        columns={columns}
        load={props.session.aiBillingApi.calls}
        fields={[
          ...reportFields,
          { key: "provider", label: "厂商" },
          { key: "model", label: "模型" },
          { key: "status", label: "核算状态", options: statuses },
          { key: "reason", label: "缺失原因", options: reasons },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            {selected.length > 0 && buttons(selected, `批量（${selected.length}）`)}
            <Button variant="outline" onClick={() => setSettings(true)}>
              保留设置
            </Button>
          </div>
        }
      />
      {action && (
        <CostActionDialog
          {...action}
          session={props.session}
          onClose={() => setAction(undefined)}
          onDone={(data) => {
            setResult(data);
            setSelected([]);
          }}
        />
      )}
      {settings && <RetentionForm session={props.session} onClose={() => setSettings(false)} />}
      {result && !action && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setResult(undefined);
          }}
        >
          <DialogContent className="max-h-[85dvh] overflow-auto sm:max-w-3xl">
            <DialogTitle>处理结果</DialogTitle>
            <DialogDescription>
              已更新 {result.items.filter((i) => i.updated).length} 条，共 {result.items.length}{" "}
              条。
            </DialogDescription>
            <BillingTable
              rows={result.items}
              columns={[
                ["调用编号", (r) => r.id],
                ["结果", (r) => (r.updated ? "已更新" : `跳过 · ${r.reason}`)],
              ]}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
