import { useState } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { tokens } from "@/features/ai-chat/usage-format";
import { billingIdentity } from "@/services/ai-billing-query";
import type { Quota, Target } from "@/services/ai-billing-types";
import { BillingList, type Column, type ListProps } from "./billing-list";
import { quotaSearch } from "./billing-search";
import { QuotaForm } from "./quota-form";

type Props = ListProps<ReturnType<typeof quotaSearch>>;
export function QuotasPage(props: Props) {
  const identity = useStore(props.session.authStore, billingIdentity);
  return <QuotaList key={JSON.stringify([identity, props.search])} {...props} />;
}
function QuotaList(props: Props) {
  const { session } = props;
  const permissions = useStore(session.authStore, (s) => s.permissions);
  const read = permissions.includes("ai_quotas:read"),
    single = permissions.includes("ai_quotas:update"),
    batch = permissions.includes("ai_quotas:batch_update");
  const [selection, setSelection] = useState<Target[]>([]);
  const [edit, setEdit] = useState<{ targets: Target[]; batch?: boolean }>();
  const columns: Column<Target | Quota>[] = [["成员", (r) => r.username]];
  if (batch)
    columns.unshift([
      "选择",
      (r) =>
        r.periodId ? (
          <Checkbox
            aria-label={`选择${r.username}`}
            checked={selection.some((t) => t.userId === r.userId)}
            onCheckedChange={(checked) =>
              setSelection((list) =>
                checked ? [...list, r] : list.filter((t) => t.userId !== r.userId),
              )
            }
          />
        ) : (
          "—"
        ),
    ]);
  if (read)
    columns.push(
      ...(
        [
          ["平台上限", "platformCap"],
          ["长期额度", "longTerm"],
          ["本期临时", "temporary"],
          ["生效额度", "effective"],
          ["已用", "used"],
          ["个人剩余", "personalRemaining"],
          ["组织剩余", "orgRemaining"],
        ] as const
      ).map(
        ([label, key]): Column<Target | Quota> => [
          label,
          (r) =>
            "platformCap" in r
              ? r[key] === null
                ? key === "effective" || key === "personalRemaining"
                  ? "共享"
                  : "未设"
                : tokens(r[key])
              : "—",
        ],
      ),
    );
  if (single)
    columns.push([
      "操作",
      (r) =>
        r.periodId ? (
          <Button variant="outline" size="sm" onClick={() => setEdit({ targets: [r] })}>
            设置额度
          </Button>
        ) : (
          "暂无账期"
        ),
    ]);
  if (!read && !single && !batch) return <p role="alert">无成员额度权限</p>;
  const api = session.aiBillingApi,
    action = batch ? "batch_update" : "update";
  const clear = () => setSelection([]);
  return (
    <>
      <BillingList
        {...props}
        title="成员额度"
        resource={read ? "quotas" : `targets-${action}`}
        parse={quotaSearch}
        fields={[{ key: "keyword", label: "成员姓名" }]}
        columns={columns}
        note="单位为 Token。成员额度不预占组织额度，当期临时值优先。"
        load={read ? api.quotas : (q, signal) => api.targets({ ...q, action }, signal)}
        onEdit={clear}
        onChange={(q) => {
          clear();
          props.onChange(q);
        }}
        actions={
          batch && selection.length > 0 ? (
            <Button onClick={() => setEdit({ targets: selection, batch: true })}>
              批量调整（{selection.length}）
            </Button>
          ) : null
        }
      />
      {edit && (
        <QuotaForm {...edit} session={session} onDone={clear} onClose={() => setEdit(undefined)} />
      )}
    </>
  );
}
