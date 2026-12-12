import { useQuery } from "@tanstack/react-query";
import type { PermissionKey } from "@xpense/shared";
import { ListPageSkeleton, ListRefreshIndicator } from "@/components/list-loading-state";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { useListSearch } from "@/hooks/use-list-search";
import { useIsMobile } from "@/hooks/use-mobile";
import { ApiError } from "../../../services/api-client";
import type { ListRentalContractsQuery, RentalApi } from "../../../services/rental-api";
import {
  normalizeRentalContractsQuery,
  rentalKeys,
  rentalQueryOptions,
} from "../../../services/rental-query";
import { ContractCards } from "./contract-cards";
import { ContractFilters } from "./contract-filters";
import { ContractTable } from "./contract-table";

export type ContractsPageProps = {
  api: RentalApi;
  organizationId: string;
  permissions: readonly PermissionKey[];
  search: ListRentalContractsQuery;
  onSearchChange: (search: ListRentalContractsQuery) => void;
  onNavigate: (contractId: string) => void;
};

export function ContractsPage({
  api,
  organizationId,
  permissions,
  search,
  onSearchChange,
  onNavigate,
}: ContractsPageProps) {
  const canRead = permissions.includes("rental_contracts:read");
  const isMobile = useIsMobile();
  const normalizedSearch = normalizeRentalContractsQuery(search);
  const applyFilters = useListSearch(onSearchChange, (next) =>
    rentalKeys.contracts(organizationId, next),
  );
  const query = useQuery({
    ...rentalQueryOptions.contracts(api, organizationId, normalizedSearch),
    enabled: canRead && Boolean(organizationId),
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey?.[1] === organizationId ? previousData : undefined,
  });
  const changeSearch = (next: ListRentalContractsQuery) => {
    onSearchChange(next);
  };
  const openDetail = (id: string) => {
    onNavigate(id);
  };
  if (!canRead)
    return (
      <main className="p-4 sm:p-6 lg:p-8">
        <p className="rounded-lg border bg-muted p-4 text-sm text-muted-foreground">
          你没有查看合同的权限。
        </p>
      </main>
    );
  const filters = (
    <ContractFilters search={normalizedSearch} pending={query.isFetching} onApply={applyFilters} />
  );
  const forbiddenError = query.error instanceof ApiError && query.error.status === 403;
  if (forbiddenError)
    return (
      <main className="space-y-4 p-4 sm:p-6 lg:p-8">
        <PageHeader />
        {filters}
        <div role="alert" className="rounded-lg border bg-muted p-4 text-sm text-muted-foreground">
          你没有查看合同的权限。
          <Button variant="link" className="ml-2 px-0" onClick={() => void query.refetch()}>
            重试
          </Button>
        </div>
      </main>
    );
  if (query.isPending && !query.data)
    return (
      <main className="space-y-4 p-4 sm:p-6 lg:p-8">
        <PageHeader />
        {filters}
        <ListPageSkeleton label="正在加载合同..." />
      </main>
    );
  if (query.isError && !query.data)
    return (
      <main className="space-y-4 p-4 sm:p-6 lg:p-8">
        <PageHeader />
        {filters}
        <QueryError error={query.error} retry={() => void query.refetch()} />
      </main>
    );
  const pageData = query.data;
  const items = pageData?.items ?? [];
  return (
    <main className="space-y-4 p-4 sm:p-6 lg:p-8">
      <PageHeader />
      {filters}
      {query.isError ? <QueryError error={query.error} retry={() => void query.refetch()} /> : null}
      {items.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">当前没有匹配的合同。</p>
      ) : isMobile ? (
        <ContractCards items={items} onNavigate={openDetail} />
      ) : (
        <ContractTable items={items} onNavigate={openDetail} />
      )}
      <ListRefreshIndicator active={query.isFetching} label="正在更新合同列表..." />
      {pageData && (items.length > 0 || pageData.page > 1) ? (
        <Pagination
          page={pageData.page}
          pageSize={pageData.pageSize}
          total={pageData.total}
          pending={query.isFetching}
          onPageSizeChange={(pageSize) => changeSearch({ ...normalizedSearch, page: 1, pageSize })}
          onPageChange={(page) =>
            changeSearch({ ...normalizedSearch, page, pageSize: pageData.pageSize })
          }
        />
      ) : null}
    </main>
  );
}

function PageHeader() {
  return (
    <header>
      <h1 className="text-2xl font-medium tracking-tight">合同管理</h1>
      <p className="text-sm text-muted-foreground">查看合同状态、租期和生命周期操作</p>
    </header>
  );
}
function QueryError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
    >
      {error instanceof ApiError && error.status === 403
        ? "你没有查看合同的权限。"
        : "加载合同失败，请稍后重试。"}
      <Button variant="link" className="ml-2 px-0" onClick={retry}>
        重试
      </Button>
    </div>
  );
}
