import { formatMinorMoney, type PersonalEntry } from "@xpense/shared";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError } from "@/services/api-client";
import type { PersonalBookkeepingApi } from "@/services/personal-bookkeeping-api";
export function PersonalEntryDeleteDialog({
  entry,
  open,
  onOpenChange,
  api,
  onDeleted,
  isCurrent,
}: {
  entry: PersonalEntry;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  api: PersonalBookkeepingApi;
  onDeleted: () => Promise<void>;
  isCurrent: () => boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function remove() {
    if (busy || !isCurrent()) return;
    setBusy(true);
    setError("");
    try {
      await api.delete({ id: entry.id });
      if (isCurrent()) {
        await onDeleted();
        if (isCurrent()) onOpenChange(false);
      }
    } catch (e) {
      if (isCurrent()) setError(e instanceof ApiError ? e.message : "删除失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!busy) onOpenChange(v);
      }}
    >
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>确认删除记录？</DialogTitle>
          <DialogDescription>
            {entry.occurredOn} · {formatMinorMoney(entry.amountMinor, "CNY")}
            。删除后不再参与统计，本期不提供恢复。
            {entry.kind === "refund" ? "删除退款将释放原消费的可退额度。" : ""}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <div>
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
            <Button variant="outline" onClick={() => void onDeleted()}>
              刷新记录
            </Button>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            取消
          </Button>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="destructive"
                  onClick={() => void remove()}
                  disabled={busy}
                  focusableWhenDisabled
                >
                  {busy ? "删除中…" : "确认删除"}
                </Button>
              }
            />
            {busy ? <TooltipContent>正在删除，请稍候</TooltipContent> : null}
          </Tooltip>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
