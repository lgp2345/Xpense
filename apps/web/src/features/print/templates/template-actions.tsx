import type { SceneCode, TemplateSummary, UpdateTemplate } from "@xpense/shared";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ManagementApi } from "@/services/print-api";
import type { TemplateListProps } from "./template-list-page";
export async function readDefault(api: Pick<ManagementApi, "list">, sceneCode: SceneCode) {
  const result = await api.list({ sceneCode, page: 1, pageSize: 1 });
  if (result.currentDefault === undefined) throw new Error("未取得默认模板，请刷新重试");
  return result.currentDefault;
}
export type RowProps = Pick<TemplateListProps, "space" | "api" | "rights" | "onCopy" | "onOpen"> & {
  row: TemplateSummary;
  run: (task: () => Promise<unknown>) => void;
  busy: boolean;
};
export function TemplateActions({ space, row, api, rights, onCopy, onOpen, run, busy }: RowProps) {
  const [confirm, setConfirm] = useState<"删除" | "停用" | null>(null);
  const editable = space === "platform" || row.source === "organization";
  const update = editable && rights.update && row.capabilities.canUpdate;
  const key = { id: row.id, expectedVersion: row.version };
  const change = (patch: Partial<Pick<UpdateTemplate, "enabled" | "isDefault" | "sortOrder">>) =>
    run(() => api.update({ ...key, ...patch }));
  return (
    <div className="flex items-center gap-1">
      <Button size="sm" variant="link" onClick={() => onOpen(row.id)}>
        {update ? "编辑" : "查看"}
      </Button>
      {rights.create && row.capabilities.canCopy && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onCopy({ id: row.id, version: row.version })}
        >
          复制
        </Button>
      )}
      {update && (
        <>
          <Button
            disabled={busy}
            size="sm"
            variant="ghost"
            onClick={() => (row.isDefault ? setConfirm("停用") : change({ enabled: !row.enabled }))}
          >
            {row.enabled ? "停用" : "启用"}
          </Button>
          {row.enabled && (
            <Button
              disabled={busy}
              size="sm"
              variant="ghost"
              onClick={() =>
                row.isDefault
                  ? change({ isDefault: false })
                  : run(async () =>
                      api.update({
                        ...key,
                        isDefault: true,
                        expectedDefault: await readDefault(api, row.sceneCode),
                      }),
                    )
              }
            >
              {row.isDefault ? "取消默认" : "设为默认"}
            </Button>
          )}
        </>
      )}
      {editable && rights.delete && row.capabilities.canDelete && (
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive"
          disabled={busy}
          onClick={() => setConfirm("删除")}
        >
          删除
        </Button>
      )}
      <AlertDialog
        open={!!confirm}
        onOpenChange={(v) => {
          if (!v) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>
            {confirm}「{row.name}」？
          </AlertDialogTitle>
          <AlertDialogDescription>
            此模板将不再用于打印。{row.isDefault ? "当前默认项也将清除。" : ""}
            {row.source === "system" ? "此操作会影响使用它的所有组织。" : ""}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                confirm === "删除" ? run(() => api.delete(key)) : change({ enabled: false })
              }
            >
              确认{confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
export function SortOrder({ row, space, api, rights, run, busy }: RowProps) {
  const [input, setInput] = useState(String(row.sortOrder));
  if (
    !rights.update ||
    !row.capabilities.canUpdate ||
    (space === "organization" && row.source === "system")
  )
    return row.sortOrder;
  const n = Number(input);
  return (
    <div className="flex items-center gap-1">
      <Input
        className="w-20"
        type="number"
        aria-label={`${row.name}排序`}
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      {input !== String(row.sortOrder) && (
        <Button
          size="sm"
          disabled={busy || !input || !Number.isInteger(n) || n < -2147483648 || n > 2147483647}
          onClick={() =>
            run(() => api.update({ id: row.id, expectedVersion: row.version, sortOrder: n }))
          }
        >
          保存
        </Button>
      )}
    </div>
  );
}
