import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PrintTemplate, TemplateRequest } from "@xpense/shared";
import { useState } from "react";
import { useStore } from "zustand";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { WebSessionDependency } from "@/services/web-session";
import { TemplateEditor } from "./template-editor";

export function TemplatesPage({ session }: { session: WebSessionDependency }) {
  const auth = useStore(session.authStore);
  const org = auth.currentOrganization?.id;
  const perms = auth.permissions;
  const manageOrg = perms.includes("print_templates:organization");
  const manageProperty =
    perms.includes("print_templates:property") && perms.includes("rental_properties:read");
  const publish = perms.includes("print_templates:publish");
  const edit = perms.includes("print_templates:edit");
  const [scope, setScope] = useState(manageOrg ? "org" : "");
  const propertyId = scope === "org" ? null : scope;
  const [editor, setEditor] = useState<{ row: PrintTemplate; copy: boolean } | null>(null);
  const [pending, setPending] = useState<{ title: string; request: TemplateRequest } | null>(null);
  const api = session.rentalFinanceApi.print;
  const client = useQueryClient();
  const properties = useQuery({
    queryKey: ["print-properties", org],
    enabled: manageProperty,
    queryFn: async () => {
      const first = await session.rentalApi.listProperties({ page: 1, pageSize: 100 });
      const all = [...first.items];
      for (let page = 2; all.length < first.total; page++) {
        const next = await session.rentalApi.listProperties({ page, pageSize: 100 });
        if (!next.items.length) break;
        all.push(...next.items);
      }
      return all;
    },
  });
  const list = useQuery({
    queryKey: ["print-templates", org, scope],
    queryFn: () => api.templates({ action: "list", propertyId }),
    enabled: Boolean(scope),
  });
  const mutate = useMutation({
    mutationFn: api.templates,
    onSuccess: async () => {
      setEditor(null);
      setPending(null);
      await client.invalidateQueries({ queryKey: ["print-templates", org] });
    },
  });
  return (
    <main className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">打印模板</h1>
          <p className="text-sm text-muted-foreground">收退款管理 / 收款单</p>
        </div>
        <Select
          value={scope}
          onValueChange={(v) => {
            setScope(v);
            mutate.reset();
          }}
        >
          <SelectTrigger aria-label="管理范围">
            <SelectValue placeholder="选择房产" />
          </SelectTrigger>
          <SelectContent>
            {manageOrg && <SelectItem value="org">组织模板</SelectItem>}
            {properties.data?.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </header>
      {!manageOrg && !manageProperty && <p role="alert">暂无模板管理范围</p>}
      {properties.isError && (
        <Button variant="outline" onClick={() => void properties.refetch()}>
          房产加载失败，重试
        </Button>
      )}
      {scope && list.isPending && <p role="status">正在读取模板…</p>}
      {list.isError && (
        <Button variant="outline" onClick={() => void list.refetch()}>
          读取失败，重试
        </Button>
      )}
      {mutate.isError && !editor && <p role="alert">{mutate.error.message}</p>}
      {list.data?.items.length === 0 && <p>暂无打印模板</p>}
      {list.data?.items.map((row) => {
        const inherited = row.propertyId !== propertyId;
        const base = { id: row.id, revision: row.revision, propertyId };
        const configure = (key: "hidden" | "enabled" | "isDefault", title: string) => (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setPending({
                title,
                request: { ...base, action: "configure", key, value: !row[key] },
              })
            }
          >
            {title}
          </Button>
        );
        return (
          <Card key={row.id}>
            <CardContent className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-medium">{row.name}</h2>
                  <Badge variant="secondary">
                    {row.hidden ? "本房产隐藏" : row.enabled ? "已启用" : "未启用"}
                  </Badge>
                  {row.isDefault && <Badge>默认</Badge>}
                </div>
                <p className="text-sm text-muted-foreground">
                  {inherited ? "继承组织 · " : ""}
                  {row.published ? `发布版 v${row.published}` : "未发布"} · {row.draft.width} ×{" "}
                  {row.draft.height ?? "连续"} mm · {row.creator}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    mutate.reset();
                    setEditor({ row, copy: false });
                  }}
                >
                  {edit && !row.builtIn && !inherited ? "编辑" : "查看"}
                </Button>
                {edit && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      mutate.reset();
                      setEditor({ row, copy: true });
                    }}
                  >
                    复制
                  </Button>
                )}
                {publish &&
                  (inherited ? (
                    configure("hidden", row.hidden ? "恢复显示" : "本店隐藏")
                  ) : (
                    <>
                      {row.published > 0 && configure("enabled", row.enabled ? "停用" : "启用")}
                      {row.enabled &&
                        configure("isDefault", row.isDefault ? "取消默认" : "设为默认")}
                      {!row.builtIn && (
                        <Button
                          size="sm"
                          onClick={() =>
                            setPending({
                              title: "发布当前草稿",
                              request: { ...base, action: "publish" },
                            })
                          }
                        >
                          发布
                        </Button>
                      )}
                    </>
                  ))}
              </div>
            </CardContent>
          </Card>
        );
      })}
      {editor && (
        <TemplateEditor
          {...editor}
          api={api}
          propertyId={propertyId}
          edit={edit}
          allowSample={perms.includes("rental_bills:read")}
          close={() => setEditor(null)}
          save={mutate.mutate}
          busy={mutate.isPending}
          error={mutate.error?.message}
        />
      )}
      <AlertDialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>确认{pending?.title}？</AlertDialogTitle>
          <AlertDialogDescription>
            更改会影响后续出单，已生成的收款单保持原样。
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pending && !mutate.isPending) mutate.mutate(pending.request);
              }}
            >
              确认
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
