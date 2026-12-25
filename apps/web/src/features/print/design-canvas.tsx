import type { Designer } from "@pdfme/ui";
import type { PrintLayout } from "@xpense/shared";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { applyDesign, designerTemplate } from "./designer-layout";

export function DesignCanvas({
  layout,
  close,
}: {
  layout: PrintLayout;
  close: (value?: PrintLayout) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const designer = useRef<Designer | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    async function mount() {
      const [{ Designer }, { text }, { fontOptions, loadFont }] = await Promise.all([
        import("@pdfme/ui"),
        import("@pdfme/schemas"),
        import("./receipt-pdf"),
      ]);
      const font = fontOptions(await loadFont());
      if (!active || !host.current) return;
      designer.current = new Designer({
        domContainer: host.current,
        template: designerTemplate(layout),
        plugins: { text },
        options: { lang: "zh", font, sidebarOpen: false },
      });
      setReady(true);
    }
    void mount().catch(() => {
      if (active) setError("画布加载失败，请关闭后重试");
    });
    return () => {
      active = false;
      const instance = designer.current;
      designer.current = null;
      queueMicrotask(() => instance?.destroy());
    };
  }, [layout]);
  function apply() {
    if (!designer.current) return;
    try {
      close(applyDesign(layout, designer.current.getTemplate()));
    } catch (e) {
      setError(e instanceof Error ? e.message : "排版无效");
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="sm:max-w-[96vw]">
        <DialogTitle>调整字段排版</DialogTitle>
        <DialogDescription>
          拖动调整水平位置、宽度和行序，可修改字号。明细前后分别排序，行高随内容变化。文字和字段增删请在字段库修改，分页以应用后的预览为准。
        </DialogDescription>
        {!ready && !error && <p role="status">正在加载画布…</p>}
        <div ref={host} className="h-[65dvh] min-w-0 overflow-hidden rounded-md border bg-muted" />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => close()}>
            取消
          </Button>
          <Button disabled={!ready} onClick={apply}>
            应用排版
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
