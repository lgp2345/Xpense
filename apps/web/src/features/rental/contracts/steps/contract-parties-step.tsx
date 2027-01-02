import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PermissionKey, RentalTenantSummary } from "@xpense/shared";
import { useContext, useEffect, useRef, useState } from "react";
import { LoadMoreButton } from "@/components/load-more-button";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import MultipleSelector, { type Option, useDebounce } from "@/components/ui/multi-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ApiError } from "../../../../services/api-client";
import type { RentalApi } from "../../../../services/rental-api";
import { invalidateTenantMutation, rentalQueryOptions } from "../../../../services/rental-query";
import {
  ContractFieldErrorsContext,
  ContractFieldMessage,
  contractFeedbackProps,
  useContractFieldFeedback,
} from "../contract-field-feedback";
import type { ContractFormValues } from "../contract-form-schema";

const tenantServiceUnavailableMessage = "租户创建服务不可用";
const tenantAlreadyExistsMessage = "租户已存在";

class TenantServiceUnavailableError extends Error {
  constructor() {
    super(tenantServiceUnavailableMessage);
    this.name = "TenantServiceUnavailableError";
  }
}

export function ContractPartiesStep({
  api,
  organizationId,
  permissions,
  values,
  onChange,
  onNames,
}: {
  api: RentalApi;
  organizationId: string;
  permissions: readonly PermissionKey[];
  values: ContractFormValues;
  onChange: (values: ContractFormValues) => void;
  onNames?: (names: Record<string, string>) => void;
}) {
  const errors = useContext(ContractFieldErrorsContext);
  const partiesFeedback = useContractFieldFeedback("parties");
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<RentalTenantSummary[]>([]);
  const [newName, setNewName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const registry = useRef(new Map<string, RentalTenantSummary>());
  const organizationRef = useRef(organizationId);
  const query = useQuery({
    ...rentalQueryOptions.tenants(api, organizationId, {
      keyword,
      page,
      pageSize: 20,
    }),
    enabled: permissions.includes("rental_tenants:read"),
    retry: false,
  });

  useEffect(() => {
    if (organizationRef.current === organizationId) return;
    organizationRef.current = organizationId;
    registry.current.clear();
    setItems([]);
    setPage(1);
  }, [organizationId]);
  useEffect(() => {
    setKeyword(debouncedSearch);
    setPage(1);
    setItems([]);
  }, [debouncedSearch]);
  useEffect(() => {
    if (!query.data) return;
    for (const tenant of query.data.items) registry.current.set(tenant.id, tenant);
    setItems((current) => mergeTenants(page === 1 ? [] : current, query.data.items));
  }, [page, query.data]);

  const selectedOptions = values.parties.map((party) => {
    const tenant = registry.current.get(party.tenantId);
    return {
      value: party.tenantId,
      label: tenant ? `${tenant.name}${tenant.isActive ? "" : " · 已停用"}` : party.tenantId,
    };
  });
  const canLoadMore = Boolean(
    query.data && query.data.page * query.data.pageSize < query.data.total,
  );
  const create = useMutation({
    mutationFn: () =>
      api.createTenant?.({ type: "individual", name: newName.trim() }) ??
      Promise.reject(new TenantServiceUnavailableError()),
    onSuccess: async (tenant) => {
      registry.current.set(tenant.id, tenant);
      await invalidateTenantMutation(queryClient, organizationId, tenant.id, "create");
      if (!values.parties.some((party) => party.tenantId === tenant.id))
        onChange({
          ...values,
          parties: [
            ...values.parties,
            {
              tenantId: tenant.id,
              isPrimaryPayer: values.parties.length === 0,
            },
          ],
        });
      setNewName("");
      setCreateError(null);
    },
    onError: (cause) => setCreateError(tenantCreateErrorMessage(cause)),
  });

  function updateParties(options: Option[]) {
    const existing = new Map(values.parties.map((party) => [party.tenantId, party]));
    const parties = options.map(
      (option) =>
        existing.get(option.value) ?? {
          tenantId: option.value,
          isPrimaryPayer: false,
        },
    );
    const first = parties[0];
    if (first && !parties.some((party) => party.isPrimaryPayer)) {
      parties[0] = { ...first, isPrimaryPayer: true };
    }
    onChange({ ...values, parties });
  }

  useEffect(() => {
    if (!onNames) return;
    const names: Record<string, string> = {};
    for (const tenant of items) names[tenant.id] = tenant.name;
    for (const party of values.parties) {
      const tenant = registry.current.get(party.tenantId);
      if (tenant) names[tenant.id] = tenant.name;
    }
    onNames(names);
  }, [onNames, values.parties, items]);

  return (
    <section aria-labelledby="contract-parties-title" className="space-y-4">
      <h2 id="contract-parties-title" className="font-medium text-lg">
        选择承租方
      </h2>
      <Field data-invalid={contractFeedbackProps(errors, "parties")["aria-invalid"]}>
        <FieldLabel htmlFor="tenant-search">搜索租户</FieldLabel>
        <MultipleSelector
          value={selectedOptions}
          options={items.map((tenant) => ({
            value: tenant.id,
            label: `${tenant.name} · ${tenant.type === "company" ? "企业" : "个人"}${
              tenant.isActive ? "" : " · 已停用"
            }`,
            disable: !tenant.isActive,
          }))}
          placeholder="搜索并选择租户"
          disabled={!permissions.includes("rental_tenants:read")}
          emptyIndicator="未找到租户。"
          commandProps={{ label: "搜索租户", shouldFilter: false }}
          inputProps={{
            id: "tenant-search",
            ...partiesFeedback,
            "aria-label": "搜索租户",
            onValueChange: setSearch,
          }}
          onChange={updateParties}
        />
        <ContractFieldMessage name="parties" />
      </Field>
      {!permissions.includes("rental_tenants:read") ? (
        <FieldDescription className="text-sm text-muted-foreground">
          你没有查看租户的权限。
        </FieldDescription>
      ) : query.isLoading ? (
        <p role="status" aria-live="polite">
          正在加载租户…
        </p>
      ) : query.isError ? (
        <div role="alert">
          租户加载失败，请重试。{" "}
          <Button type="button" variant="link" onClick={() => void query.refetch()}>
            重试
          </Button>
        </div>
      ) : !items.length && !search ? (
        <p role="status" aria-live="polite">
          未找到租户。
        </p>
      ) : null}
      {canLoadMore ? (
        <LoadMoreButton
          pending={query.isFetching}
          onClick={() => setPage((current) => current + 1)}
        >
          加载更多租户
        </LoadMoreButton>
      ) : null}
      {permissions.includes("rental_tenants:create") ? (
        <Field data-invalid={Boolean(createError)}>
          <FieldLabel htmlFor="contract-new-tenant">新租户名称</FieldLabel>
          <div className="flex gap-2">
            <Input
              id="contract-new-tenant"
              aria-invalid={Boolean(createError)}
              aria-describedby={createError ? "contract-new-tenant-error" : undefined}
              aria-label="新租户名称"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="快速新增租户"
            />
            <Button
              type="button"
              disabled={!newName.trim() || create.isPending}
              onClick={() => create.mutate()}
            >
              新增租户
            </Button>
          </div>
          <FieldError id="contract-new-tenant-error">{createError}</FieldError>
        </Field>
      ) : null}
      <FieldSet className="grid gap-2">
        <FieldLabel id="primary-payer-label" className="font-medium text-sm mb-2">
          主付款人
        </FieldLabel>
        <RadioGroup
          aria-labelledby="primary-payer-label"
          name="primary-payer"
          value={values.parties.find((party) => party.isPrimaryPayer)?.tenantId ?? null}
          onValueChange={(tenantId) =>
            onChange({
              ...values,
              parties: values.parties.map((party) => ({
                ...party,
                isPrimaryPayer: party.tenantId === tenantId,
              })),
            })
          }
        >
          <div className="flex gap-2 items-center">
            {values.parties.map((party) => (
              <Field orientation="horizontal" key={party.tenantId}>
                <RadioGroupItem id={`payer-${party.tenantId}`} value={party.tenantId} />
                <FieldLabel htmlFor={`payer-${party.tenantId}`}>
                  {tenantName(party.tenantId, registry.current)}
                </FieldLabel>
              </Field>
            ))}
          </div>
        </RadioGroup>
      </FieldSet>
      <FieldDescription aria-live="polite" className="text-sm text-muted-foreground">
        {values.parties.length} 位承租方，主付款人{" "}
        {values.parties.filter((party) => party.isPrimaryPayer).length} 位
      </FieldDescription>
    </section>
  );
}

function mergeTenants(
  current: RentalTenantSummary[],
  next: RentalTenantSummary[],
): RentalTenantSummary[] {
  const merged = new Map(current.map((tenant) => [tenant.id, tenant]));
  for (const tenant of next) merged.set(tenant.id, tenant);
  return [...merged.values()];
}

function tenantName(id: string, registry: Map<string, RentalTenantSummary>): string {
  return registry.get(id)?.name ?? id;
}

function tenantCreateErrorMessage(cause: unknown): string {
  if (cause instanceof TenantServiceUnavailableError) return tenantServiceUnavailableMessage;
  if (cause instanceof ApiError && cause.status === 409) return tenantAlreadyExistsMessage;
  if (cause instanceof Error && cause.message === tenantAlreadyExistsMessage)
    return tenantAlreadyExistsMessage;
  return "租户创建失败，请重试。";
}
