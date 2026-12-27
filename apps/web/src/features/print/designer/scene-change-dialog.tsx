import { diffBindings, inspectDraft, printScenes, type SceneCode } from "@xpense/shared";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { IssueList, type PanelProps } from "./field-reference";
import { reconcileDraft } from "./table-mappings";
export function SceneChangeDialog({
  session,
  sceneCode,
  close,
}: PanelProps & { sceneCode: SceneCode; close: () => void }) {
  const { draft } = session;
  const next = reconcileDraft(draft, { ...draft, sceneCode });
  const issues = [...diffBindings(draft, next), ...inspectDraft(next)];
  const footer = [
    ...next.paginationSettings.totals.names,
    ...next.paginationSettings.signatures.names,
  ];
  const retained = next.template.schemas
    .flat()
    .filter((c) => !issues.some((i) => i.component === c.name))
    .map((c) => c.name + (footer.includes(c.name) ? "（页尾）" : ""));
  return (
    <AlertDialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <AlertDialogContent>
        <AlertDialogTitle>
          切换到{printScenes().find((s) => s.sceneCode === sceneCode)?.name}？
        </AlertDialogTitle>
        <AlertDialogDescription>
          保留画布和纸张，清除默认标记。请在保存前修复失效绑定，或改为停用。
        </AlertDialogDescription>
        <div className="max-h-[50dvh] space-y-3 overflow-auto text-sm">
          <p>保留　{retained.join("、") || "无"}</p>
          <p>待核对　{issues.length ? "" : "无"}</p>
          <IssueList issues={issues} />
        </div>
        <AlertDialogFooter>
          <Button variant="outline" onClick={close}>
            取消
          </Button>
          <Button
            onClick={() => {
              session.change(next);
              close();
            }}
          >
            确认切换
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
