import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { fieldsFor, inspectDraft, type PrintDraft, printScenes } from "@xpense/shared";
import { ArrowLeft, PanelLeft } from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsMobile } from "@/hooks/use-mobile";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { clearPrintQueries, invalidatePrintQueries, printKeys } from "@/services/print-query";
import { DesignerCanvas } from "./designer-canvas";
import type { DesignerHandle } from "./designer-loader";
import { FieldReference } from "./field-reference";
import { LeaveDialog } from "./leave-dialog";
import { SamplePreview } from "./sample-preview";
import { TableMappings } from "./table-mappings";
import { TemplateSettings } from "./template-settings";
import { TemplateSwitcher } from "./template-switcher";
import { type DesignSessionOptions, useDesignSession } from "./use-design-session";
export type DesignerPageProps = DesignSessionOptions & {
  contextKey: string;
  fullscreen?: boolean;
  onBack: () => void;
};
type Action = "save" | "leave" | "switch";
export function TemplateDesignerPage(props: DesignerPageProps) {
  const { contextKey, api, rights, onBack } = props;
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
  const [preview, setPreview] = useState<PrintDraft>();
  const [confirm, setConfirm] = useState<Action>();
  const [problem, setProblem] = useState("");
  const blocker = useBlocker({
    shouldBlockFn: () => dirty || saving,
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
  const sidebar = (
    <Tabs defaultValue="fields" className="h-full min-h-0">
      <TabsList className="w-full">
        {rights.read && <TabsTrigger value="list">模板</TabsTrigger>}
        <TabsTrigger value="fields">字段</TabsTrigger>
        <TabsTrigger value="mapping">映射{issues.length ? ` (${issues.length})` : ""}</TabsTrigger>
      </TabsList>
      {rights.read && (
        <TabsContent value="list" className="min-h-0 overflow-auto">
          <TemplateSwitcher session={session} api={api} contextKey={contextKey} />
        </TabsContent>
      )}
      <TabsContent value="fields" className="min-h-0 overflow-auto">
        {catalog.isError && <p role="alert">字段加载失败，已显示内置字段</p>}
        <FieldReference {...panel} />
      </TabsContent>
      <TabsContent value="mapping" className="min-h-0 overflow-auto">
        <TableMappings {...panel} />
      </TabsContent>
    </Tabs>
  );
  const pending = session.pending || blocked;
  return (
    <main
      className={cn(
        "flex min-h-[32rem] min-w-0 flex-col gap-3",
        props.fullscreen ? "h-dvh bg-background p-3" : "h-[calc(100dvh-9rem)]",
      )}
    >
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
        {mobile ? (
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetContent side="left" className="p-4">
              <SheetHeader>
                <SheetTitle>工具箱</SheetTitle>
              </SheetHeader>
              {sidebar}
            </SheetContent>
          </Sheet>
        ) : (
          open && (
            <aside
              aria-label="工具箱"
              className="absolute inset-y-0 left-0 z-10 w-80 shrink-0 rounded-md border bg-background p-3 shadow-lg @min-[1100px]:static @min-[1100px]:border-0 @min-[1100px]:p-0 @min-[1100px]:shadow-none"
            >
              {sidebar}
            </aside>
          )
        )}
        <div className="min-w-0 flex-1">
          {view ? (
            <SamplePreview draft={draft} />
          ) : (
            <DesignerCanvas
              key={revision}
              ref={canvas}
              session={session}
              onSave={() => void run("save")}
            />
          )}
        </div>
      </div>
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
