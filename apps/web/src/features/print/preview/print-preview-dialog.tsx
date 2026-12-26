import { Download, ExternalLink, Printer } from "lucide-react";
import { useState } from "react";
import { LoadMoreButton } from "@/components/load-more-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { downloadPdf, printPdf } from "./pdf-actions";
import { PdfViewer } from "./pdf-viewer";
import { type PreviewOptions, usePrintPreview } from "./use-print-preview";
export type PrintPreviewProps = PreviewOptions & { onClose: () => void };
export function PrintPreviewDialog(props: PrintPreviewProps) {
  const state = usePrintPreview(props);
  const [loaded, setLoaded] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const { url, selected, problem, listError, loading } = state;
  const ready = url && loaded === url;
  const name = props.target.sceneCode === "rental.bill.collection" ? "账单收款单" : "押金收款单";
  if (!props.authorized) return null;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogContent className="flex h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="gap-1 px-5 pt-5 pb-3">
          <DialogTitle>打印预览 · {name}</DialogTitle>
          <DialogDescription>账单编号 {props.target.billNumber}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-3 px-5 pb-4">
          <Select
            value={selected?.id ?? ""}
            onValueChange={state.choose}
            disabled={!state.choices.length}
          >
            <SelectTrigger className="w-full sm:w-80" aria-label="打印模板">
              <SelectValue placeholder="请选择打印模板" />
            </SelectTrigger>
            <SelectContent>
              {state.choices.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name} · {c.source === "system" ? "系统" : "组织"}
                  {c.id === state.preferred ? " · 首选" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {state.more && <LoadMoreButton pending={loading} onClick={state.loadMore} />}
          {selected && (
            <span className="text-muted-foreground text-sm tabular-nums">
              {selected.width} × {selected.height} mm
            </span>
          )}
          {url && (
            <Button
              variant="ghost"
              size="sm"
              className="ms-auto"
              onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
            >
              <ExternalLink />
              新页打开
            </Button>
          )}
          {listError && (
            <Button variant="outline" onClick={state.retryList}>
              重新加载模板
            </Button>
          )}
        </div>
        {listError && (
          <p role="alert" className="px-5 pb-3 text-sm text-destructive">
            {listError}
          </p>
        )}
        <section
          className="grid min-h-0 flex-1 place-items-center border-y bg-muted text-sm text-muted-foreground"
          aria-live="polite"
        >
          {url && failed !== url ? (
            <PdfViewer
              key={url}
              url={url}
              onReady={() => setLoaded(url)}
              onError={() => setFailed(url)}
            />
          ) : (
            <div className="grid justify-items-center gap-3 px-6 text-center">
              {url
                ? "无法内嵌预览，请在新页打开或下载 PDF"
                : problem ||
                  (selected
                    ? "正在生成预览…"
                    : loading
                      ? "正在加载模板…"
                      : state.choices.length
                        ? "请重新选择模板"
                        : listError
                          ? "模板加载失败"
                          : "暂无可用打印模板，请联系管理员进行配置")}
              {problem && selected && (
                <Button variant="outline" onClick={() => state.choose(selected.id)}>
                  重新生成
                </Button>
              )}
            </div>
          )}
        </section>
        <DialogFooter className="flex-row flex-wrap justify-end p-4">
          <Button variant="outline" onClick={props.onClose}>
            取消
          </Button>
          <Button
            variant="outline"
            disabled={!ready && failed !== url}
            onClick={() => url && downloadPdf(url, `${props.target.billNumber}.pdf`)}
          >
            <Download />
            下载 PDF
          </Button>
          <Button disabled={!ready} onClick={() => url && printPdf(url)}>
            <Printer />
            确认打印
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
