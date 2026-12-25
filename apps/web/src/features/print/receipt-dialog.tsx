import { replaceEqualDeep, useMutation, useQuery } from "@tanstack/react-query";
import type { ReceiptResult, RentalCashEntry } from "@xpense/shared";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PrintApi } from "@/services/print-api";

import { printableSheets, printSheets, ReceiptPreview } from "./receipt-preview";

export function ReceiptDialog({
  entry,
  api,
  org,
  canPrint,
  close,
  refresh,
}: {
  entry: RentalCashEntry;
  api: PrintApi;
  org: string;
  canPrint: boolean;
  close: () => void;
  refresh: () => void;
}) {
  const receiptId = entry.id;
  const [templateId, setTemplate] = useState("");
  const [current, setCurrent] = useState<ReceiptResult>();
  const [message, setMessage] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const status = useQuery({
    queryKey: ["print-status", org, receiptId],
    queryFn: () => api.receipt({ action: "status", receiptId }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const data = current ?? status.data;
  const mutation = useMutation({
    mutationFn: api.receipt,
    gcTime: 0,
    onSuccess: (next, input) => {
      if (!ref.current) return;
      if (input.action === "preview") {
        setCurrent(next);
        if (next.snapshotId) refresh();
        return;
      }
      // jsonb 可能重排键。内容相同时沿用已解码的页图，避免打印前重新挂载。
      const same =
        data?.document && replaceEqualDeep(data.document, next.document) === data.document;
      flushSync(() => setCurrent(same ? { ...next, document: data.document } : next));
      if (!next.snapshotId) {
        setMessage("收款内容或模板已变化，请重新核对。");
        return;
      }
      refresh();
      if (!same) {
        setMessage("该笔收款已从其他入口出单，请核对后补打。");
        return;
      }
      try {
        printSheets(ref.current);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "打印窗口打开失败");
      }
    },
    onError: () => {
      setCurrent(undefined);
      setTemplate("");
      void status.refetch();
      refresh();
    },
  });
  const doc = data?.document;
  function submit() {
    if (!doc || !ref.current || mutation.isPending) return;
    setMessage("");
    try {
      printableSheets(ref.current);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "无法分页，请调整模板");
      return;
    }
    if (data?.snapshotId) mutation.mutate({ action: "reprint", receiptId });
    else if (data?.token)
      mutation.mutate({ action: "confirm", receiptId, templateId, token: data.token });
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) close();
      }}
    >
      <DialogContent className="sm:max-w-5xl max-h-[94dvh] overflow-auto">
        <DialogTitle>{data?.snapshotId ? "查看收款单" : "开具收款单"}</DialogTitle>
        <DialogDescription>
          {entry.receiptNumber} · {entry.occurredOn}
        </DialogDescription>
        {status.isPending && <p role="status">正在读取收款记录…</p>}
        {status.isError && (
          <Button variant="outline" onClick={() => void status.refetch()}>
            加载失败，重试
          </Button>
        )}
        {data?.revoked ? (
          <p role="status">收款已撤销</p>
        ) : (
          data &&
          !data.snapshotId &&
          !mutation.isPending &&
          (data.choices.length ? (
            <Select
              value={templateId}
              onValueChange={(id) => {
                setMessage("");
                setTemplate(id);
                setCurrent(undefined);
                mutation.mutate({ action: "preview", receiptId, templateId: id });
              }}
            >
              <SelectTrigger aria-label="打印模板">
                <SelectValue placeholder="请选择打印模板" />
              </SelectTrigger>
              <SelectContent>
                {data.choices.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                    {t.isDefault ? "(默认)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p>请先配置收款单打印模板</p>
          ))
        )}
        {mutation.isPending && <p role="status">正在处理…</p>}
        {(mutation.error || message) && <p role="alert">{message || mutation.error?.message}</p>}
        <div ref={ref} className="min-w-0">
          {doc && <ReceiptPreview layout={doc.layout} data={doc.data} />}
        </div>
        <DialogFooter>
          {!mutation.isPending && (
            <>
              <Button variant="outline" onClick={close}>
                关闭预览
              </Button>
              {doc && !data?.revoked && canPrint && (
                <Button onClick={submit}>{data?.snapshotId ? "补打" : "确认出单并打印"}</Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
