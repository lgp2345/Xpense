import { useQuery } from "@tanstack/react-query";
import type { OrganizationDetail, OrganizationListQuery } from "@xpense/shared";
import { useState } from "react";
import { useStore } from "zustand";
import { SecondaryPageLayout } from "@/components/layout/secondary-page-layout";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ServiceActions } from "@/features/ai-billing/platform/service-actions";
import { SubscriptionStatus } from "@/features/ai-billing/platform/subscriptions-page";
import { useListSearch } from "@/hooks/use-list-search";
import { toast } from "@/lib/toast";
import { billingIdentity, billingKey } from "@/services/ai-billing-query";
import { organizationsKeys, organizationsQueryOptions } from "@/services/organizations-query";
import { switchWebOrganization, type WebSessionDependency } from "@/services/web-session";
import { OrganizationRow } from "./organization-columns";
import { OrganizationFilters } from "./organization-filters";

export function OrganizationListPage({
  session,
  query,
  onQueryChange,
  onDetail,
  onEntered,
  onCreate,
}: {
  session: WebSessionDependency;
  query: OrganizationListQuery;
  onQueryChange: (query: OrganizationListQuery) => void;
  onDetail: (id: string) => void;
  onEntered: () => void;
  onCreate?: () => void;
}) {
  const userId = useStore(session.authStore, (state) => state.currentUser?.id ?? "");
  const isPlatformAdmin = useStore(
    session.authStore,
    (state) => state.currentUser?.isSuperAdmin ?? false,
  );
  const applyFilters = useListSearch(onQueryChange, (next) => organizationsKeys.list(userId, next));
  const result = useQuery({
    ...organizationsQueryOptions.list(session.organizationsApi, userId, query),
    enabled: Boolean(userId) && isPlatformAdmin,
  });
  const identity = useStore(session.authStore, billingIdentity);
  const ids = result.data?.items.map((r) => r.id).join(",");
  const options = { organizationIds: ids, page: 1, pageSize: query.pageSize };
  const services = useQuery({
    queryKey: billingKey({ identity, space: "platform" }, "subscriptions", options),
    enabled: isPlatformAdmin && !!ids && !!session.aiBillingApi?.subscriptions,
    queryFn: ({ signal }) => session.aiBillingApi.subscriptions(options, signal),
  });
  const byOrg = new Map(
    services.data?.items.map((row) => [
      row.organizationId,
      <div key={row.organizationId} className="space-y-1">
        <SubscriptionStatus row={row} />
        <ServiceActions session={session} row={row} />
      </div>,
    ]),
  );
  const [entering, setEntering] = useState<string | null>(null);
  async function enter(organization: OrganizationDetail) {
    if (entering) return;
    setEntering(organization.id);
    try {
      await switchWebOrganization(session.authApi, session.authStore, organization.id, session);
      if (session.authStore.getState().currentOrganization?.id === organization.id) onEntered();
    } catch (error) {
      toast.error(error, "进入组织失败，请稍后重试。");
    } finally {
      setEntering(null);
    }
  }
  return (
    <SecondaryPageLayout
      title="组织管理"
      actions={onCreate ? <Button onClick={onCreate}>创建组织</Button> : undefined}
      description="查看组织资料、负责人及运行状态，选择组织进入业务工作区。"
      breadcrumbs={[
        { key: "platform", label: "平台管理" },
        { key: "organizations", label: "组织管理" },
      ]}
    >
      <OrganizationFilters query={query} pending={result.isFetching} onApply={applyFilters} />
      {services.isError && (
        <p role="alert">
          AI 服务状态加载失败。
          <Button variant="link" onClick={() => void services.refetch()}>
            重试
          </Button>
        </p>
      )}
      {result.isPending ? (
        <p role="status">正在加载组织…</p>
      ) : result.isError ? (
        <div role="alert" className="space-y-3">
          <p>加载组织失败，请稍后重试。</p>
          <Button variant="outline" onClick={() => void result.refetch()}>
            重试
          </Button>
        </div>
      ) : (
        <>
          <Table className="min-w-160">
            <TableHeader>
              <TableRow>
                {["组织名称", "币种", "状态", "负责人", "AI 服务", "操作"].map((name) => (
                  <TableHead key={name}>{name}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.data.items.map((organization) => (
                <OrganizationRow
                  aiService={byOrg.get(organization.id) ?? (services.isFetching ? "加载中…" : "—")}
                  key={organization.id}
                  organization={organization}
                  onDetail={() => onDetail(organization.id)}
                  onEnter={() => void enter(organization)}
                  pending={entering !== null}
                />
              ))}
            </TableBody>
          </Table>
          {result.data.items.length === 0 ? (
            <p role="status" className="py-12 text-center text-sm text-muted-foreground">
              暂无符合条件的组织
            </p>
          ) : null}
          <Pagination
            page={query.page}
            pageSize={query.pageSize}
            total={result.data.total}
            onPageChange={(page) => onQueryChange({ ...query, page })}
            onPageSizeChange={(pageSize) => onQueryChange({ ...query, page: 1, pageSize })}
          />
        </>
      )}
    </SecondaryPageLayout>
  );
}
