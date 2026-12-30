import { lazyRouteComponent, useNavigate, useRouter } from "@tanstack/react-router";
import type { ListQuery, PermissionKey, Space } from "@xpense/shared";
import { useMemo } from "react";
import { z } from "zod";
import { useStore } from "zustand";
import { useSecondaryPageBack } from "@/hooks/use-secondary-page-back";
import { printContextKey } from "@/services/print-query";
import type { WebSessionDependency } from "@/services/web-session";
import type { DesignIntent } from "./designer/design-session";
export const PrintList = lazyRouteComponent(
  () => import("./templates/template-list-page"),
  "TemplateListPage",
);
export const PrintDesigner = lazyRouteComponent(
  () => import("./designer/template-designer-page"),
  "TemplateDesignerPage",
);
export function printRights(space: Space, permissions: PermissionKey[]) {
  const can = (action: "create" | "read" | "update" | "delete") =>
    space === "platform" || permissions.includes(`print_templates:${action}`);
  return { read: can("read"), create: can("create"), update: can("update"), delete: can("delete") };
}
export { requirePlatformRouteAccess as requirePlatformPrintAccess } from "@/routes/-shared/access";

const copySearch = z
  .object({
    sourceId: z.uuid().optional(),
    version: z
      .union([
        z.int32().positive(),
        z
          .string()
          .regex(/^[1-9]\d*$/)
          .pipe(z.coerce.number<string>().int().positive().max(2147483647)),
      ])
      .optional(),
  })
  .refine((q) => !!q.sourceId === !!q.version);
export function validateCopySearch(input: unknown) {
  return copySearch.parse(input);
}
export function creationIntent(search: ReturnType<typeof validateCopySearch>): DesignIntent {
  return search.sourceId && search.version
    ? { mode: "copy", id: search.sourceId, version: search.version }
    : { mode: "new" };
}
export function PrintRoute({
  session,
  space,
  initial,
  search,
}: {
  session: WebSessionDependency;
  space: Space;
  initial?: DesignIntent;
  search?: ListQuery;
}) {
  const { authStore, printApi } = session;
  const scope = useStore(authStore, (s) => s.accessScope);
  const admin = useStore(authStore, (s) => s.currentUser?.isSuperAdmin);
  const permissions = useStore(authStore, (s) => s.permissions);
  const org = useStore(authStore, (s) => s.currentOrganization?.id ?? null);
  const sessionId = useStore(authStore, (s) => s.session?.id);
  const navigate = useNavigate();
  const router = useRouter();
  const api = useMemo(() => printApi.manage(space), [printApi, space]);
  const platform = space === "platform";
  const rights = printRights(space, permissions);
  const list = platform ? "/platform/print/templates" : "/print/templates";
  const create = platform ? "/platform/print/templates/new" : "/print/templates/new";
  const detail = platform
    ? "/platform/print/templates/$templateId"
    : "/print/templates/$templateId";
  const back = useSecondaryPageBack(() =>
    rights.read
      ? void navigate({ to: list, search: { page: 1, pageSize: 20 } })
      : void navigate({ to: "/" }),
  );
  if (!sessionId || (platform ? !admin : scope !== "organization" || !org)) return null;
  const contextKey = printContextKey(sessionId, space, platform ? null : org);
  if (initial) {
    if ((initial.mode !== "new" && !rights.read) || (initial.mode !== "open" && !rights.create))
      return <p role="alert">没有操作权限</p>;
    return (
      <PrintDesigner
        key={contextKey}
        initial={initial}
        fullscreen={platform}
        api={api}
        contextKey={contextKey}
        rights={rights}
        onBack={back}
        onSaved={({ id }) => {
          if (!rights.read) {
            back();
            return;
          }
          if (initial.mode !== "open" || initial.id !== id)
            void navigate({ to: detail, params: { templateId: id }, replace: true });
        }}
      />
    );
  }
  if (!search || !rights.read) return <p role="alert">没有查看权限</p>;
  return (
    <PrintList
      key={contextKey}
      api={api}
      contextKey={contextKey}
      space={space}
      rights={rights}
      search={search}
      onSearchChange={(next) => void navigate({ to: list, search: next, replace: true })}
      onCreate={() => {
        if (platform) {
          const { href } = router.buildLocation({ to: create, search: {} });
          window.open(href, "_blank", "noopener,noreferrer");
          return;
        }
        void navigate({ to: create, search: {} });
      }}
      onOpen={(templateId) => {
        const target = { to: detail, params: { templateId } } as const;
        if (platform) {
          window.open(router.buildLocation(target).href, "_blank", "noopener,noreferrer");
          return;
        }
        void navigate(target);
      }}
      onCopy={({ id, version }) => void navigate({ to: create, search: { sourceId: id, version } })}
    />
  );
}
