import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import {
  fieldsFor,
  firstLayoutOverlap,
  inspectDraft,
  type PrintDraft,
  printScenes,
} from "@xpense/shared";
import { ArrowLeft, Braces, Layers, PanelLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { clearPrintQueries, invalidatePrintQueries, printKeys } from "@/services/print-query";
import { DesignerCanvas } from "./designer-canvas";
import type { DesignerHandle } from "./designer-loader";
import { DesignerToolbox } from "./designer-toolbox";
import { LeaveDialog } from "./leave-dialog";
import { SamplePreview } from "./sample-preview";
import { StaticSchemaEditor, TemplateJsonEditor } from "./template-editors";
import { TemplateSettings } from "./template-settings";
import { type DesignSessionOptions, useDesignSession } from "./use-design-session";
export type DesignerPageProps = DesignSessionOptions & {
  contextKey: string;
  fullscreen?: boolean;
  onBack: () => void;
};
type Action = "save" | "leave" | "switch";
export function TemplateDesignerPage(props: DesignerPageProps) {
  const { contextKey, api, onBack } = props;
  const client = useQueryClient();
  const [saved, setSaved] = useState<Parameters<NonNullable<DesignerPageProps["onSaved"]>>[0]>();
  const session = useDesignSession({
    ...props,
    onSaved: () => {
      void invalidatePrintQueries(client, contextKey);
      toast.success("模板已保存");
    },
  });
  const { draft, loading, ready, saving, mode, dirty, revision } = session;
  useEffect(() => {
    if (saved && !dirty && !saving) {
      setSaved(undefined);
      props.onSaved?.(saved);
    }
  }, [saved, dirty, saving, props.onSaved]);
  const view = mode === "view";
  const mobile = useIsMobile();
  const canvas = useRef<DesignerHandle>(null);
  const [open, setOpen] = useState(true);
  const [settings, setSettings] = useState(false);
  const [editor, setEditor] = useState<{ kind: "static" | "json"; draft: PrintDraft }>();
  const [preview, setPreview] = useState<PrintDraft>();
  const [confirm, setConfirm] = useState<Action>();
  const [problem, setProblem] = useState("");
  const blocker = useBlocker({
    shouldBlockFn: () => !!editor || dirty || saving,
    enableBeforeUnload: false,
    withResolver: true,
  });
  useEffect(() => () => clearPrintQueries(client, contextKey), [client, contextKey]);
  useEffect(() => {
    if (!revision) return;
    setSettings(false);
    setProblem("");
    setPreview(undefined);
    if (mobile && revision > 1) setOpen(false);
  }, [revision, mobile]);
  const catalog = useQuery({
    queryKey: printKeys.fields(contextKey, draft.sceneCode),
    queryFn: ({ signal }) => api.fields(draft.sceneCode, signal),
    enabled: ready,
    retry: false,
    gcTime: 0,
  });
  const issues = inspectDraft(draft);
  const panel = { session, fields: catalog.data ?? fieldsFor(draft.sceneCode), issues };
  const blocked = blocker.status === "blocked";
  useEffect(() => {
    if (editor && blocker.status === "blocked") {
      blocker.reset();
      toast.error("请先应用或取消当前编辑");
    }
  }, [blocker, editor]);
  function edit(kind: "static" | "json") {
    try {
      const current = canvas.current?.getDraft() ?? draft;
      setEditor({ kind, draft: current });
      setProblem("");
    } catch {
      setProblem("无法读取画布，请检查当前组件");
    }
  }
  function apply(next: PrintDraft) {
    session.change(next);
    setEditor(undefined);
    setProblem("");
  }
  function snapshot() {
    if (view) return draft;
    if (!canvas.current) throw Error("请等待设计器加载完成");
    return canvas.current.getDraft();
  }
  async function run(action: Action, persist = true, confirmed = false) {
    setProblem("");
    try {
      const next = persist ? snapshot() : draft;
      if (persist && !confirmed && session.original.enabled && !next.enabled) {
        setConfirm(action);
        return;
      }
      setConfirm(undefined);
      if (action === "switch") {
        await session.proceed(persist, next);
        return;
      }
      if (persist) {
        const result = await session.save(next);
        if (action === "save") setSaved(result);
      }
      if (action === "leave" && blocker.status === "blocked") blocker.proceed();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "保存失败");
    }
  }
  const message = problem || session.error;
  if (!ready)
    return (
      <div role="status">
        {loading ? "正在加载模板…" : message}{" "}
        <Button variant="outline" onClick={onBack}>
          返回
        </Button>
      </div>
    );
  const overlap = firstLayoutOverlap(draft.template.schemas);
  const pending = session.pending || (blocked && !editor);
  const layout = cn(
    "flex min-h-[32rem] min-w-0 flex-col gap-3",
    props.fullscreen ? "h-dvh bg-background p-3" : "h-[calc(100dvh-9rem)]",
  );
  if (editor?.kind === "static")
    return (
      <main className={layout}>
        <StaticSchemaEditor draft={editor.draft} apply={apply} close={() => setEditor(undefined)} />
      </main>
    );
  return (
    <main className={layout}>
      <header className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="ghost" aria-label="返回" onClick={onBack}>
          <ArrowLeft />
        </Button>
        <Button
          variant={open ? "secondary" : "outline"}
          title={open ? "收起工具箱" : "查看模板、字段和映射"}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <PanelLeft />
          工具箱
        </Button>
        <div className="min-w-32 flex-1">
          <h1 className="truncate text-lg font-semibold">{draft.name || "新增打印模板"}</h1>
          <p className="text-xs text-muted-foreground">
            租赁账单 · {printScenes().find((s) => s.sceneCode === draft.sceneCode)?.name} ·{" "}
            {loading ? "加载中" : view ? "只读" : dirty ? "未保存" : "无修改"}
          </p>
        </div>
        {!view && (
          <>
            {draft.template.backgroundPdf ? (
              <span className="text-xs text-muted-foreground">PDF 底图 · 固定页数</span>
            ) : (
              <Button
                variant="outline"
                disabled={saving || loading}
                onClick={() => edit("static")}
                title="Static schema · 编辑每页重复显示的内容"
              >
                <Layers />
                静态层
              </Button>
            )}
            <Button
              variant="outline"
              disabled={saving || loading}
              onClick={() => edit("json")}
              title="编辑模板 JSON"
            >
              <Braces />
              JSON
            </Button>
          </>
        )}
        {session.saved && session.canCopy && (
          <Button
            variant="outline"
            disabled={saving || loading}
            onClick={() => {
              if (session.saved) void session.navigate({ mode: "copy", ...session.saved });
            }}
          >
            复制
          </Button>
        )}
        <Button variant="outline" onClick={() => setSettings(true)}>
          设置
        </Button>
        <Button
          variant="outline"
          disabled={loading}
          onClick={() => {
            try {
              setPreview(structuredClone(snapshot()));
              setProblem("");
            } catch {
              setProblem("请等待设计器加载完成");
            }
          }}
        >
          模拟预览
        </Button>
        {!view && (
          <Button
            onClick={() => void run("save")}
            disabled={
              saving ||
              loading ||
              issues.some((i) => i.kind === "fatal" || draft.enabled || draft.isDefault)
            }
          >
            {saving ? "保存中…" : "保存"}
          </Button>
        )}
      </header>
      {overlap && (
        <p role="status" className="text-xs text-warning break-words">
          第 {overlap.page} 页「{overlap.names.join("」与「")}
          」边框重叠，请在模拟预览中检查文字是否遮挡。可继续保存和打印。
        </p>
      )}
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      {!!issues.length && (
        <Button
          className="justify-start truncate"
          variant="secondary"
          onClick={() => setSettings(true)}
        >
          {issues.length} 项需检查 · {issues[0]?.component} {issues[0]?.reason}
        </Button>
      )}
      <div className="@container relative flex min-h-0 flex-1 gap-3" inert={saving || loading}>
        <DesignerToolbox
          panel={panel}
          api={api}
          contextKey={contextKey}
          failed={catalog.isError}
          open={open}
          setOpen={setOpen}
          mobile={mobile}
        />
        <div className="min-w-0 flex-1">
          {view ? (
            <SamplePreview draft={draft} />
          ) : (
            <DesignerCanvas
              key={revision}
              ref={canvas}
              session={session}
              onSave={() => {
                if (!editor) void run("save");
              }}
            />
          )}
        </div>
      </div>
      {editor?.kind === "json" && (
        <TemplateJsonEditor draft={editor.draft} apply={apply} close={() => setEditor(undefined)} />
      )}
      <Sheet open={settings} onOpenChange={setSettings}>
        <SheetContent className="w-full gap-0 sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>模板设置</SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-auto px-5 pb-6">
            <TemplateSettings key={revision} {...panel} />
          </div>
          <div className="border-t p-4 text-right">
            <Button onClick={() => setSettings(false)}>完成</Button>
          </div>
        </SheetContent>
      </Sheet>
      {preview && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) setPreview(undefined);
          }}
        >
          <DialogContent className="flex h-[90dvh] flex-col sm:max-w-5xl">
            <DialogHeader>
              <DialogTitle>模拟预览 · {preview.name}</DialogTitle>
            </DialogHeader>
            <SamplePreview draft={preview} />
          </DialogContent>
        </Dialog>
      )}
      {pending && !confirm && (
        <LeaveDialog
          saving={saving}
          error={message}
          cancel={() => {
            session.cancel();
            if (blocker.status === "blocked") blocker.reset();
          }}
          proceed={(save) => void run(blocked ? "leave" : "switch", save)}
        />
      )}
      {confirm && (
        <AlertDialog
          open
          onOpenChange={(v) => {
            if (!v) setConfirm(undefined);
          }}
        >
          <AlertDialogContent>
            <AlertDialogTitle>确认停用当前模板？</AlertDialogTitle>
            <AlertDialogDescription>
              保存后，此模板将从可打印列表移除，原默认标记也会清除。
            </AlertDialogDescription>
            <AlertDialogFooter>
              <Button variant="outline" onClick={() => setConfirm(undefined)}>
                取消
              </Button>
              <Button onClick={() => void run(confirm, true, true)}>确认停用并保存</Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </main>
  );
}
