import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Price } from "@/services/ai-billing-types";
import { BillingList, BillingTable, type Column, type ListProps } from "../billing-list";
import { priceSearch } from "../billing-search";
import { PriceVersionForm } from "./price-version-form";
export function PricesPage(props: ListProps<ReturnType<typeof priceSearch>>) {
  const [creating, setCreating] = useState(false),
    [snapshot, setSnapshot] = useState<Price>();
  const columns: Column<Price>[] = [
    ["厂商", (r) => r.provider],
    ["模型", (r) => r.model],
    ["版本", (r) => ({ current: "当前", historical: "历史", future: "未来" })[r.status]],
    ["生效时刻", (r) => r.effectiveAt],
    ["分时时区", (r) => r.timeZone],
    ["命中输入", (r) => r.rateHit],
    ["未命中输入", (r) => r.rateMiss],
    ["输出", (r) => r.rateOutput],
    [
      "每周时段",
      (r) =>
        r.windows.length ? (
          <Button size="sm" variant="outline" onClick={() => setSnapshot(r)}>
            {r.windows.length} 个时段
          </Button>
        ) : (
          "统一价格"
        ),
    ],
    [
      "操作",
      (r) => (
        <a
          className="text-primary underline-offset-4 hover:underline"
          href={`/platform/ai/calls?${new URLSearchParams({ model: r.model, provider: r.provider, status: "pending" })}`}
        >
          待核算调用
        </a>
      ),
    ],
  ];
  return (
    <>
      <BillingList
        {...props}
        platform
        title="模型价格"
        note="单价为人民币元 / 百万 Token。新增版本可补录历史价格，不会自动改写既有成本。"
        columns={columns}
        load={props.session.aiBillingApi.prices}
        parse={priceSearch}
        resource="prices"
        fields={[
          { key: "provider", label: "厂商" },
          { key: "model", label: "模型" },
        ]}
        actions={<Button onClick={() => setCreating(true)}>新增价格版本</Button>}
      />
      {creating && <PriceVersionForm session={props.session} onClose={() => setCreating(false)} />}
      {snapshot && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) setSnapshot(undefined);
          }}
        >
          <DialogContent className="max-h-[85dvh] overflow-auto sm:max-w-3xl">
            <DialogTitle>{snapshot.model} · 分时价格</DialogTitle>
            <DialogDescription>{snapshot.timeZone}，结束早于开始表示跨午夜。</DialogDescription>
            <BillingTable
              rows={snapshot.windows}
              columns={[
                ["星期", (r) => "一二三四五六日"[r.weekday - 1]],
                ["开始", (r) => r.start],
                ["结束", (r) => r.end],
                ["命中输入", (r) => r.rateHit],
                ["未命中输入", (r) => r.rateMiss],
                ["输出", (r) => r.rateOutput],
              ]}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
