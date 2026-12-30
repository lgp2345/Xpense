import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { billingIdentity, refreshBilling } from "@/services/ai-billing-query";
import type { BatchResult, Preview, QuotaResult } from "@/services/ai-billing-types";
import type { WebSessionDependency } from "@/services/web-session";
import { BillingTable, type Column } from "./billing-list";

export function QuotaPreviewDialog({
  session,
  preview,
  onClose,
  onDone,
}: {
  session: WebSessionDependency;
  preview: Preview;
  onClose: () => void;
  onDone?: () => void;
}) {
  const [result, setResult] = useState<BatchResult>();
  const [requestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  const client = useQueryClient();
  const columns: Column<QuotaResult>[] = [
    ["成员", (r) => r.username],
    ["原额度", (r) => r.original ?? "未设"],
    ["目标额度", (r) => r.target ?? "未设"],
    ["实际生效", (r) => r.effective ?? "共享"],
    ["处理结果", (r) => r.reason ?? (result ? "已更新" : "允许")],
  ];
  async function confirm() {
    if (busy || result) return;
    setBusy(true);
    setFailed(false);
    const identity = billingIdentity(session.authStore.getState());
    try {
      setResult(
        await session.aiBillingApi.batchUpdate({ previewId: preview.previewId, requestId }),
      );
      onDone?.();
      await refreshBilling(client, identity, "quota");
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{result ? "批量调整结果" : "核对批量调整"}</DialogTitle>
          <DialogDescription>
            {result
              ? `已更新 ${result.updated} 人，跳过 ${result.skipped} 人`
              : `允许 ${preview.allowed} 人，跳过 ${preview.skipped} 人。确认时将再次校验每位成员的额度。`}
          </DialogDescription>
        </DialogHeader>
        <BillingTable rows={(result ?? preview).items} columns={columns} />
        {failed && <p role="alert">提交失败。请重试，如预览失效请关闭后重新核对。</p>}
        <DialogFooter>
          {busy ? (
            <p role="status">正在提交…</p>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>
                关闭
              </Button>
              {!result && preview.allowed > 0 && (
                <Button onClick={() => void confirm()}>确认批量调整</Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
