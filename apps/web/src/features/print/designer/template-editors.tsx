import { type PrintDraft, pdfmeTemplate } from "@xpense/shared";
import { Braces, Copy, IndentIncrease, Layers } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/toast";
import { DesignerCanvas } from "./designer-canvas";
import type { DesignerHandle } from "./designer-loader";
import {
  applyStaticSchema,
  applyTemplateJson,
  MissingBackground,
  staticCanvas,
} from "./template-edit";

type EditorProps = {
  draft: PrintDraft;
  apply: (next: PrintDraft) => void;
  close: () => void;
};

function useDiscard(changed: boolean, close: () => void) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);
  return {
    cancel: () => (changed ? setConfirm(true) : close()),
    dialog: confirm && (
      <AlertDialog open onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogTitle>放弃本次编辑？</AlertDialogTitle>
          <AlertDialogDescription>尚未应用的修改将丢失，原模板保持不变。</AlertDialogDescription>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              继续编辑
            </Button>
            <Button variant="destructive" onClick={close}>
              放弃修改
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    ),
  };
}

export function StaticSchemaEditor({ draft, apply, close }: EditorProps) {
  const initial = useMemo(() => staticCanvas(draft), [draft]);
  const [work, change] = useState(initial);
  const canvas = useRef<DesignerHandle>(null);
  const [error, setError] = useState("");
  const discard = useDiscard(
    JSON.stringify(work.template) !== JSON.stringify(initial.template),
    close,
  );
  function finish() {
    try {
      if (!canvas.current) throw Error("请等待静态层加载完成");
      apply(applyStaticSchema(draft, canvas.current.getDraft().template));
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法应用静态层");
    }
  }
  return (
    <>
      <header className="flex flex-wrap items-center gap-2">
        <Layers className="size-5" aria-hidden="true" />
        <div className="min-w-44 flex-1">
          <h1 className="text-lg font-semibold">编辑静态层</h1>
          <p className="text-xs text-muted-foreground">
            内容在每页重复显示，表格使用固定行。页码可用{" "}
            <code>{"{currentPage} / {totalPages}"}</code>，业务字段可用{" "}
            <code>{"{billNumber}"}</code>。
          </p>
        </div>
        <Button variant="outline" onClick={discard.cancel}>
          取消
        </Button>
        <Button onClick={finish}>结束编辑</Button>
      </header>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="min-h-0 flex-1">
        <DesignerCanvas
          ref={canvas}
          session={{ draft: work, change, revision: 1 }}
          onSave={finish}
        />
      </div>
      {discard.dialog}
    </>
  );
}

export function TemplateJsonEditor({ draft, apply, close }: EditorProps) {
  const initial = useMemo(() => JSON.stringify(pdfmeTemplate(draft.template), null, 2), [draft]);
  const [source, setSource] = useState(initial);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const discard = useDiscard(source !== initial, close);
  const gutter = useRef<HTMLPreElement>(null);
  const lines = useMemo(
    () =>
      source
        .split("\n")
        .map((_, i) => i + 1)
        .join("\n"),
    [source],
  );
  function update(value: string) {
    setMissing(false);
    setSource(value);
    setError("");
  }
  async function commit(format = false, choice?: File | "blank") {
    setBusy(true);
    try {
      if (format) update(JSON.stringify(JSON.parse(source), null, 2));
      else apply(await applyTemplateJson(draft, source, choice));
    } catch (e) {
      if (e instanceof MissingBackground) setMissing(true);
      if (e instanceof SyntaxError) {
        const at = e.message.match(/line (\d+) column (\d+)/);
        setError(
          at
            ? `JSON 格式错误，请检查第 ${at[1]} 行第 ${at[2]} 列`
            : "JSON 格式错误，请检查引号、逗号和括号",
        );
      } else setError(e instanceof Error ? e.message : "无法应用模板，请检查 JSON");
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(source);
      toast.success("已复制模板 JSON");
    } catch {
      setError("无法访问剪贴板，请在编辑框中手动复制");
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) discard.cancel();
      }}
    >
      <DialogContent className="flex h-[88dvh] flex-col gap-3 p-4 sm:max-w-4xl sm:p-5">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="flex items-center gap-2">
            <Braces className="size-5" />
            编辑模板 JSON
          </DialogTitle>
          <DialogDescription>
            应用后更新画布和静态层，保留模板设置。返回设计器后点击「保存」生效。
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border bg-muted/30">
          <div className="flex items-center gap-1 border-b bg-muted/60 px-2 py-1">
            <span className="mr-auto truncate pl-1 font-mono text-xs text-muted-foreground">
              template.json
            </span>
            <Button size="sm" variant="ghost" onClick={() => void commit(true)} disabled={busy}>
              <IndentIncrease />
              格式化
            </Button>
            <Button size="sm" variant="ghost" onClick={copy}>
              <Copy />
              复制
            </Button>
          </div>
          <div className="flex min-h-0 flex-1">
            <pre
              aria-hidden="true"
              ref={gutter}
              className="shrink-0 select-none overflow-hidden border-r bg-muted/40 px-3 py-3 text-right font-mono text-sm leading-6 text-muted-foreground"
            >
              {lines}
            </pre>
            <Textarea
              aria-label="模板 JSON"
              aria-invalid={!!error}
              spellCheck={false}
              wrap="off"
              value={source}
              readOnly={busy}
              className="min-h-0 flex-1 resize-none rounded-none border-0 bg-transparent py-3 font-mono text-sm leading-6 shadow-none focus-visible:ring-inset"
              onScroll={(e) => {
                if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
              }}
              onChange={(e) => update(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation();
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                  e.preventDefault();
                  if (!busy) void commit();
                }
              }}
            />
          </div>
        </div>
        {missing && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border p-3">
            <p className="w-full text-sm text-muted-foreground">
              选择原 PDF 后自动应用。使用 A4 空白画布仅保留组件和原坐标，不含底图。
            </p>
            <Input
              type="file"
              accept="application/pdf,.pdf"
              aria-label="补充 PDF 底图"
              disabled={busy}
              className="min-w-0 flex-1 basis-52"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (file) void commit(false, file);
              }}
            />
            <Button variant="outline" disabled={busy} onClick={() => void commit(false, "blank")}>
              使用 A4 空白画布
            </Button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {error ? (
            <p role="alert" className="mr-auto min-w-0 break-all text-destructive text-sm">
              {error}
            </p>
          ) : (
            <span className="mr-auto text-xs text-muted-foreground">
              {source === initial ? "无修改" : "尚未应用"}
            </span>
          )}
          <Button variant="outline" onClick={discard.cancel} disabled={busy}>
            取消
          </Button>
          {!missing && (
            <Button disabled={busy} onClick={() => void commit()}>
              应用到画布
            </Button>
          )}
        </div>
        {discard.dialog}
      </DialogContent>
    </Dialog>
  );
}
