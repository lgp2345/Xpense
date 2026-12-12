import type { PermissionKey, PermissionTreeNode } from "@xpense/shared";
import { useState } from "react";
import { DataTableToolbar } from "@/components/data-table/toolbar";
import { useClientTable } from "@/components/data-table/use-client-table";
import { ListPageSkeleton } from "@/components/list-loading-state";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { useClientListQuery } from "@/hooks/use-client-list-query";
import type {
  CreateRoleRequest,
  IamApi,
  IamRoleWithPermissions,
  UpdateRoleRequest,
} from "../../services/iam-api";
import { webIamApi } from "../../services/web-session";
import { createRoleColumns } from "./role-columns";
import { RoleEditorDialog, type RoleEditorInput, RoleEditorSaveError } from "./role-editor-dialog";
import { RoleTable } from "./role-table";

type RolesApi = Pick<
  IamApi,
  | "listRoles"
  | "getRoleMenus"
  | "createRole"
  | "deleteRole"
  | "getPermissionTree"
  | "editRole"
  | "editRolePermissions"
>;

type RolesPageProps = {
  organizationId?: string;
  api?: RolesApi;
  permissionTreeItems?: PermissionTreeNode[];
  permissions: PermissionKey[];
  roleItems?: IamRoleWithPermissions[];
};

function loadRolesData(api: RolesApi, canUpdatePermissions: boolean) {
  return Promise.all([
    api.listRoles(),
    canUpdatePermissions ? api.getPermissionTree() : Promise.resolve([] as PermissionTreeNode[]),
  ]);
}

export function RolesPage({
  api = webIamApi,
  organizationId,
  permissionTreeItems,
  permissions,
  roleItems,
}: RolesPageProps) {
  const canEditMetadata = permissions.includes("roles:update");
  const canUpdatePermissions = permissions.includes("roles:permissions:update");
  const [isMutating, setIsMutating] = useState(false);
  const [mutationError, setErrorMessage] = useState<string | null>(null);
  const list = useClientListQuery<[IamRoleWithPermissions[], PermissionTreeNode[]]>({
    queryKey: ["iam", "roles", organizationId, canUpdatePermissions],
    queryFn: () => loadRolesData(api, canUpdatePermissions),
    initialData:
      roleItems && (!canUpdatePermissions || permissionTreeItems)
        ? [roleItems, canUpdatePermissions ? (permissionTreeItems ?? []) : []]
        : undefined,
    onSearch: () => setErrorMessage(null),
  });
  const [roles, availablePermissionTree] = list.data ?? [[], []];
  const errorMessage = mutationError ?? (list.isError ? "加载角色和权限失败，请稍后重试。" : null);

  async function handleCreate(input: RoleEditorInput): Promise<boolean> {
    const request: CreateRoleRequest = input;
    setErrorMessage(null);

    try {
      await api.createRole(request);
    } catch {
      return false;
    }

    try {
      await list.refresh();
    } catch {
      setErrorMessage("角色已新增，但刷新列表失败，请稍后重试。");
    }

    return true;
  }

  async function handleUpdate(roleId: string, input: UpdateRoleRequest): Promise<boolean> {
    setErrorMessage(null);

    if (canEditMetadata) {
      try {
        await api.editRole({
          roleId,
          name: input.name,
          description: input.description,
        });
      } catch {
        throw new RoleEditorSaveError("basic-info");
      }
    }

    if (canUpdatePermissions && input.permissionKeys !== undefined) {
      try {
        await api.editRolePermissions({ roleId, permissionKeys: input.permissionKeys });
      } catch {
        throw new RoleEditorSaveError("permissions");
      }
    }

    try {
      await list.refresh();
    } catch {
      setErrorMessage("角色已更新，但刷新列表失败，请稍后重试。");
    }

    return true;
  }

  async function handleDelete(roleId: string): Promise<boolean> {
    setErrorMessage(null);
    setIsMutating(true);

    try {
      await api.deleteRole(roleId);
    } catch {
      setErrorMessage("删除角色失败，请稍后重试。");
      return false;
    } finally {
      setIsMutating(false);
    }

    try {
      await list.refresh();
    } catch {
      setErrorMessage("角色已删除，但刷新列表失败，请稍后重试。");
    }

    return true;
  }

  const canCreate = permissions.includes("roles:create");

  const table = useClientTable(
    roles,
    createRoleColumns({
      onViewMenus: api.getRoleMenus,
      canUpdatePermissions,
      isMutating,
      permissions,
      permissionTree: availablePermissionTree,
      onDelete: handleDelete,
      onUpdate: handleUpdate,
    }),
  );

  return (
    <main className="space-y-4 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">角色管理</h1>
          <p className="text-sm text-muted-foreground">组织访问控制</p>
        </div>
        {canCreate ? (
          <RoleEditorDialog
            canUpdatePermissions={canUpdatePermissions}
            permissionTree={availablePermissionTree}
            triggerLabel="新增角色"
            onSubmit={handleCreate}
          />
        ) : null}
      </header>

      {errorMessage ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          role="alert"
        >
          <span>{errorMessage}</span>
          <Button
            size="sm"
            variant="outline"
            disabled={list.isFetching || isMutating}
            onClick={() => list.search()}
          >
            重试
          </Button>
        </div>
      ) : null}

      {list.isLoading ? (
        <ListPageSkeleton label="正在加载角色和权限..." />
      ) : (
        <>
          <DataTableToolbar
            pending={list.isFetching || isMutating}
            onSearch={list.search}
            table={table}
            searchPlaceholder="搜索角色..."
            filters={[
              {
                columnId: "isSystem",
                mode: "single",
                allLabel: "全部类型",
                title: "类型",
                options: [
                  { label: "系统角色", value: "true" },
                  { label: "自定义角色", value: "false" },
                ],
              },
            ]}
          />

          {roles.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">当前没有角色。</p>
          ) : (
            <>
              <RoleTable table={table} />
              <Pagination
                page={table.state.pagination.pageIndex + 1}
                pageSize={table.state.pagination.pageSize}
                total={table.getFilteredRowModel().rows.length}
                pending={isMutating}
                onPageChange={(page) => table.setPageIndex(page - 1)}
                onPageSizeChange={(pageSize) => table.setPageSize(pageSize)}
              />
            </>
          )}
        </>
      )}
    </main>
  );
}
