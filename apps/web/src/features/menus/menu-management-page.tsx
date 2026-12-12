import type { MenuConfigurationNode, PermissionKey } from "@xpense/shared";
import { useEffect, useRef, useState } from "react";
import { ListPageSkeleton } from "@/components/list-loading-state";
import { Button } from "@/components/ui/button";
import { useClientListQuery } from "@/hooks/use-client-list-query";
import type { IamApi } from "../../services/iam-api";
import { webIamApi } from "../../services/web-session";
import { MenuFormDialog } from "./menu-form-dialog";
import type { MenuFormValues, MenuRouteOption } from "./menu-form-schema";
import type { MenuSearch } from "./menu-search";
import { MenuTreeTable } from "./menu-tree-table";

type MenusApi = Pick<
  IamApi,
  "addMenu" | "deleteMenu" | "editMenu" | "editMenuOrder" | "getMenuConfiguration"
>;

type MenuManagementPageProps = {
  organizationId?: string;
  api?: MenusApi;
  menuItems?: MenuConfigurationNode[];
  search?: MenuSearch;
  onSearchChange?: (search: MenuSearch) => void;
  onAuthorizedMenusRefresh: () => Promise<void>;
  permissions: PermissionKey[];
  routeOptions: MenuRouteOption[];
};

type EditorState =
  | { kind: "create"; initialParentId: number | null }
  | { kind: "edit"; node: MenuConfigurationNode };

const SYNCHRONIZATION_ERROR = "菜单操作已成功，但配置与导航同步未完成，请重试同步。";

export function MenuManagementPage({
  api = webIamApi,
  organizationId,
  menuItems,
  search,
  onSearchChange,
  onAuthorizedMenusRefresh,
  permissions,
  routeOptions,
}: MenuManagementPageProps) {
  const [isMutating, setIsMutating] = useState(false);
  const [mutationError, setRequestError] = useState<string | null>(null);
  const [hasPendingSynchronization, setHasPendingSynchronization] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const list = useClientListQuery({
    queryKey: ["iam", "menus", organizationId, menuItems !== undefined],
    queryFn: () => api.getMenuConfiguration(),
    initialData: menuItems,
    onSearch: () => setRequestError(null),
  });
  const nodes = list.data ?? [];
  const busy = list.isFetching || isMutating;
  const requestError =
    mutationError ??
    (list.isError && !hasPendingSynchronization ? "加载菜单配置失败，请稍后重试。" : null);
  // 组织切换或卸载后，不再用旧配置触发当前组织的导航同步。
  const scope = useRef<{ api: MenusApi; organizationId?: string } | null>(null);
  useEffect(() => {
    scope.current = { api, organizationId };
    return () => {
      scope.current = null;
    };
  }, [api, organizationId]);

  async function handleSave(input: MenuFormValues): Promise<boolean> {
    if (!editor || busy) {
      return false;
    }

    setRequestError(null);
    setIsMutating(true);

    try {
      if (editor.kind === "edit") {
        await api.editMenu({ ...input, id: editor.node.id });
      } else {
        await api.addMenu(input);
      }
    } catch {
      setIsMutating(false);
      return false;
    }

    await refreshAfterMutation();

    return true;
  }

  async function handleMove(node: MenuConfigurationNode, direction: "up" | "down") {
    if (busy) {
      return;
    }

    setRequestError(null);
    setIsMutating(true);

    try {
      await api.editMenuOrder(node.id, direction);
    } catch {
      setRequestError("调整菜单顺序失败，请稍后重试。");
      setIsMutating(false);
      return;
    }

    await refreshAfterMutation();
  }

  async function handleDelete(node: MenuConfigurationNode) {
    if (node.children.length > 0 || busy) {
      return;
    }

    setRequestError(null);
    setIsMutating(true);

    try {
      await api.deleteMenu(node.id);
    } catch {
      setRequestError("删除菜单节点失败，请稍后重试。");
      setIsMutating(false);
      return;
    }

    await refreshAfterMutation();
  }

  async function refreshAfterMutation() {
    setHasPendingSynchronization(true);
    await synchronizeConfigurationAndAuthorizedMenus();
    setIsMutating(false);
  }

  async function handleSynchronizationRetry() {
    setIsMutating(true);
    await synchronizeConfigurationAndAuthorizedMenus();
    setIsMutating(false);
  }

  async function synchronizeConfigurationAndAuthorizedMenus() {
    const currentScope = scope.current;
    try {
      await list.refresh();
      if (scope.current !== currentScope) return;
      await onAuthorizedMenusRefresh();
      setHasPendingSynchronization(false);
    } catch {
      setHasPendingSynchronization(true);
    }
  }

  const canCreate = permissions.includes("menus:create");
  const canUpdate = permissions.includes("menus:update");
  const canDelete = permissions.includes("menus:delete");
  const editorKey =
    editor?.kind === "edit"
      ? `edit-${editor.node.id}`
      : `create-${editor?.initialParentId ?? "root"}`;

  return (
    <main className="space-y-4 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">菜单管理</h1>
          <p className="text-sm text-muted-foreground">配置当前组织的导航、页面和按钮权限节点</p>
        </div>
        {canCreate ? (
          <Button
            disabled={busy}
            onClick={() => setEditor({ kind: "create", initialParentId: null })}
          >
            新增根节点
          </Button>
        ) : null}
      </header>

      {hasPendingSynchronization ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/50 px-4 py-3 text-sm text-foreground"
          role="alert"
        >
          <span>{SYNCHRONIZATION_ERROR}</span>
          <Button
            disabled={busy}
            size="sm"
            variant="outline"
            onClick={() => void handleSynchronizationRetry()}
          >
            重试同步
          </Button>
        </div>
      ) : null}

      {requestError ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          role="alert"
        >
          <span>{requestError}</span>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => list.search()}>
            重试
          </Button>
        </div>
      ) : null}

      {list.isLoading ? (
        <ListPageSkeleton label="正在加载菜单配置..." />
      ) : (
        <MenuTreeTable
          canCreate={canCreate}
          canDelete={canDelete}
          canUpdate={canUpdate}
          isMutating={busy}
          onSearch={list.search}
          nodes={nodes}
          search={search}
          onSearchChange={onSearchChange}
          onAddChild={(node) => setEditor({ kind: "create", initialParentId: node.id })}
          onDelete={handleDelete}
          onEdit={(node) => setEditor({ kind: "edit", node })}
          onMove={handleMove}
        />
      )}

      {editor ? (
        <MenuFormDialog
          busy={busy}
          key={editorKey}
          initialParentId={editor.kind === "create" ? editor.initialParentId : undefined}
          node={editor.kind === "edit" ? editor.node : undefined}
          open
          routeOptions={routeOptions}
          tree={nodes}
          onOpenChange={(open) => {
            if (!open) {
              setEditor(null);
            }
          }}
          onSubmit={handleSave}
        />
      ) : null}
    </main>
  );
}
