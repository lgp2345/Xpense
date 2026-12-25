import { useMutation, useQuery } from "@tanstack/react-query";
import { layoutSchema, type PrintTemplate, type TemplateRequest } from "@xpense/shared";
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
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PrintApi } from "@/services/print-api";
import { DesignCanvas } from "./design-canvas";
import { sample } from "./document-types/receipt/sample";
import { FieldEditor, PaperPicker } from "./field-editor";
import { pages } from "./pagination";
import { ReceiptPreview } from "./receipt-preview";

type Props = {
  row: PrintTemplate;
  api: PrintApi;
  copy: boolean;
  propertyId: string | null;
  edit: boolean;
  allowSample: boolean;
  busy: boolean;
  error?: string;
  close: () => void;
  save: (r: TemplateRequest) => void;
};
export function TemplateEditor({
  row,
  api,
  copy,
  propertyId,
  edit,
  allowSample,
  busy,
  error,
  close,
  save,
}: Props) {
  const [layout, setLayout] = useState(row.draft);
  const [name, setName] = useState(row.name + (copy ? " 副本" : ""));
  const [count, setCount] = useState(2);
  const [id, setId] = useState("");
  const [version, setVersion] = useState(0);
  const [restore, setRestore] = useState(false);
  const [warning, setWarning] = useState("");
  const writable = edit && (copy || (!row.builtIn && row.propertyId === propertyId));
  const base = { id: row.id, propertyId, revision: row.revision };
  const history = useQuery({
    queryKey: ["print-history", row.id, row.revision, propertyId],
    enabled: !copy && propertyId === row.propertyId && !!row.published,
    queryFn: () => api.templates({ action: "history", id: row.id, propertyId }),
    gcTime: 0,
  });
  const source = useMutation({ mutationFn: api.receipt, gcTime: 0 });
  const data = { ...(source.data?.sample ?? sample(count)), creator: copy ? null : row.creator };
  const selected = history.data?.versions?.find((v) => v.version === version);
  const [design, setDesign] = useState(false);
  const checked = layoutSchema.safeParse(layout);
  function submit() {
    if (!name.trim()) return setWarning("请输入模板名称");
    if (!checked.success) return setWarning("请检查字段范围和重叠情况，流水号、实收总额必须显示");
    try {
      pages(layout, data);
    } catch {
      return setWarning("无法分页，请调整纸张尺寸或字号");
    }
    setWarning("");
    save({ ...base, action: copy ? "copy" : "save", name, layout });
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o && !busy) close();
      }}
    >
      <DialogContent className="sm:max-w-[94vw] max-h-[94dvh] overflow-y-auto">
        <DialogTitle>{copy ? "复制模板" : row.name}</DialogTitle>
        <DialogDescription>
          最后编辑人 {row.updatedBy} · {new Date(row.updatedAt).toLocaleString()}
        </DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          {writable && (
            <Label>
              模板名称
              <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            </Label>
          )}
          {writable && !version && (
            <Button
              variant="outline"
              disabled={!checked.success || busy}
              onClick={() => setDesign(true)}
            >
              画布排版
            </Button>
          )}
          {design && (
            <DesignCanvas
              layout={layout}
              close={(value) => {
                if (value) setLayout(value);
                setDesign(false);
              }}
            />
          )}
          {copy && <PaperPicker layout={layout} onChange={setLayout} />}
          <Button
            variant="outline"
            onClick={() => {
              source.reset();
              setCount(count === 2 ? 15 : 2);
            }}
          >
            {count === 2 ? "多页样例" : "两行样例"}
          </Button>
          {propertyId && allowSample && (
            <>
              <Input
                className="w-64"
                aria-label="本店收款流水号或 ID"
                placeholder="本店收款流水号或 ID"
                value={id}
                onChange={(e) => {
                  source.reset();
                  setId(e.target.value);
                }}
              />
              <Button
                variant="outline"
                onClick={() =>
                  source.mutate({ action: "sample", receiptId: id.trim(), propertyId })
                }
              >
                预览真实收款
              </Button>
            </>
          )}
          {writable && !version && (
            <Button
              onClick={() => {
                if (!busy) submit();
              }}
            >
              {busy ? "保存中…" : copy ? "创建副本" : "保存草稿"}
            </Button>
          )}
        </div>
        {history.isError && <p role="alert">历史版本加载失败</p>}
        {history.data?.versions?.length ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={() => setVersion(0)}>
              当前草稿
            </Button>
            {history.data.versions.map((v) => (
              <Button
                key={v.version}
                size="sm"
                variant={version === v.version ? "default" : "outline"}
                onClick={() => setVersion(v.version)}
              >
                v{v.version}
              </Button>
            ))}
            {writable && selected && <Button onClick={() => setRestore(true)}>恢复为草稿</Button>}
          </div>
        ) : null}
        {(warning || error || source.error) && (
          <p role="alert" className="text-destructive">
            {warning || error || source.error?.message}
          </p>
        )}
        <div className="flex flex-col gap-5 lg:flex-row">
          {writable && !version && (
            <div className="lg:w-72 shrink-0">
              <FieldEditor
                layout={layout}
                onChange={(v) => {
                  setLayout(v);
                  setWarning("");
                }}
              />
            </div>
          )}
          <div className="min-w-0 flex-1">
            {source.isPending ? (
              <p role="status">读取中…</p>
            ) : checked.success || selected ? (
              <ReceiptPreview data={data} layout={selected?.layout ?? layout} />
            ) : (
              <p role="alert">请检查纸型和字段位置。必填字段不可隐藏，同行字段不能重叠。</p>
            )}
          </div>
        </div>
        <AlertDialog open={restore} onOpenChange={setRestore}>
          <AlertDialogContent>
            <AlertDialogTitle>将 v{version} 恢复为草稿？</AlertDialogTitle>
            <AlertDialogDescription>
              这会覆盖 {row.updatedBy} 在 {new Date(row.updatedAt).toLocaleString()}{" "}
              保存的草稿及当前未保存内容，已发布版本不变。
            </AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction onClick={() => save({ ...base, action: "restore", version })}>
                确认覆盖
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}
