import type { PermissionKey } from "@xpense/shared";
import { useState } from "react";
import { DataTableToolbar } from "@/components/data-table/toolbar";
import { useClientTable } from "@/components/data-table/use-client-table";
import { ListPageSkeleton } from "@/components/list-loading-state";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { useClientListQuery } from "@/hooks/use-client-list-query";
import { toast } from "@/lib/toast";
import type { WebSessionDependency } from "@/services/web-session";
import type { IamApi, IamMember, IamRole } from "../../services/iam-api";
import { webIamApi } from "../../services/web-session";
import { createMemberColumns } from "./member-columns";
import { MemberFormDialog } from "./member-form-dialog";
import type { MemberFormValues } from "./member-form-schema";
import { MemberTable } from "./member-table";

type MembersApi = Pick<
  IamApi,
  "listMembers" | "createMember" | "updateMember" | "listRoles" | "listMemberAccounts"
>;

type MembersPageProps = {
  session?: WebSessionDependency;
  organizationId?: string;
  api?: MembersApi;
  actorRoleKey?: string;
  isSuperAdmin?: boolean;
  onMembersChanged?: () => Promise<void>;
  members?: IamMember[];
  permissions: PermissionKey[];
  roles?: IamRole[];
};

function loadMembersData(api: MembersApi, canReadRoles: boolean) {
  return Promise.all([
    api.listMembers(),
    canReadRoles ? api.listRoles() : Promise.resolve([] as IamRole[]),
  ]);
}

export function MembersPage({
  session,
  api = webIamApi,
  organizationId,
  members,
  permissions,
  roles,
  actorRoleKey,
  isSuperAdmin = false,
  onMembersChanged,
}: MembersPageProps) {
  const canManageOwners = isSuperAdmin || actorRoleKey === "owner";
  const canReadRoles = permissions.includes("roles:read");
  const [isMutating, setIsMutating] = useState(false);
  const [mutationError, setErrorMessage] = useState<string | null>(null);
  const list = useClientListQuery<[IamMember[], IamRole[]]>({
    queryKey: ["iam", "members", organizationId, canReadRoles],
    queryFn: () => loadMembersData(api, canReadRoles),
    initialData:
      members && (!canReadRoles || roles)
        ? [members, canReadRoles ? (roles ?? []) : []]
        : undefined,
    onSearch: () => setErrorMessage(null),
  });
  const [memberItems, roleItems] = list.data ?? [[], []];
  const errorMessage = mutationError ?? (list.isError ? "加载成员列表失败，请稍后重试。" : null);

  async function runMutation(operation: () => Promise<unknown>, error: string): Promise<boolean> {
    setErrorMessage(null);
    setIsMutating(true);

    try {
      await operation();
      await list.refresh();
      await onMembersChanged?.();
      return true;
    } catch {
      setErrorMessage(error);
      return false;
    } finally {
      setIsMutating(false);
    }
  }

  async function handleCreate(input: MemberFormValues) {
    setErrorMessage(null);
    await api.createMember(input);
    toast.success("成员添加成功");

    try {
      await list.refresh();
    } catch {
      setErrorMessage("加载成员列表失败，请稍后重试。");
    }
  }

  async function handleEdit(member: IamMember, input: MemberFormValues) {
    setErrorMessage(null);
    await api.updateMember(member.id, {
      roleIds: input.roleIds,
      ...(input.status !== member.status ? { status: input.status } : {}),
    });
    toast.success("成员已更新");

    try {
      await list.refresh();
      await onMembersChanged?.();
    } catch {
      setErrorMessage("加载成员列表失败，请稍后重试。");
    }
  }

  async function handleStatusChange(memberId: string, status: "active" | "disabled") {
    const succeeded = await runMutation(
      () => api.updateMember(memberId, { status }),
      "更新成员状态失败，请稍后重试。",
    );

    if (succeeded) {
      toast.success(status === "active" ? "成员已启用" : "成员已禁用");
    }
  }

  const canCreate = canReadRoles && permissions.includes("members:create");
  const memberActionPermissions = canReadRoles
    ? permissions
    : permissions.filter((permission) => permission !== "members:update");

  const table = useClientTable(
    memberItems,
    createMemberColumns({
      session,
      isMutating,
      canManageOwners,
      permissions: memberActionPermissions,
      roles: roleItems,
      onEdit: handleEdit,
      onStatusChange: handleStatusChange,
    }),
  );

  return (
    <main className="space-y-4 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">成员管理</h1>
          <p className="text-sm text-muted-foreground">组织访问控制</p>
        </div>
        {canCreate ? (
          <MemberFormDialog
            roles={roleItems.filter((role) => canManageOwners || role.key !== "owner")}
            onLookupAccount={api.listMemberAccounts}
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
        <ListPageSkeleton label="正在加载成员..." />
      ) : (
        <>
          <DataTableToolbar
            pending={list.isFetching || isMutating}
            onSearch={list.search}
            table={table}
            searchKey="account"
            searchPlaceholder="搜索邮箱、手机号或用户名..."
            filters={[
              {
                columnId: "roleName",
                mode: "multiple",
                allLabel: "全部角色",
                title: "角色",
                options: roleItems.map((role) => ({
                  label: role.name,
                  value: role.id,
                })),
              },
              {
                columnId: "status",
                mode: "single",
                allLabel: "全部状态",
                title: "状态",
                options: [
                  { label: "已启用", value: "active" },
                  { label: "已禁用", value: "disabled" },
                ],
              },
            ]}
          />

          {memberItems.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">当前没有成员。</p>
          ) : (
            <>
              <MemberTable table={table} />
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
