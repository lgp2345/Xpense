import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { quotaSearch } from "@/features/ai-billing/billing-search";
import { requireRegisteredRouteAccess } from "@/routes/-shared/access";
import {
  defineRegisteredPage,
  preloadRegisteredRoutePage,
  RegisteredRouteLeaf,
} from "@/routes/-shared/registered-page";
import { RouteAccessPending } from "@/routes/-shared/status";
import type { WebSessionDependency } from "@/services/web-session";

const QuotasPage = lazyRouteComponent(
  () => import("@/features/ai-billing/quotas-page"),
  "QuotasPage",
);
export const Route = createFileRoute("/_authenticated/(ai)/ai-usage/quotas")({
  staticData: { routeKey: "AiQuotas" },
  validateSearch: quotaSearch,
  beforeLoad: async ({ context, location, params, search }) => ({
    ...(await preloadRegisteredRoutePage(
      requireRegisteredRouteAccess(context, location, "AiQuotas"),
      QuotasPage,
    )),
    registeredPage: defineRegisteredPage({
      routeKey: "AiQuotas",
      cacheParams: params,
      render: ({ session }) => <Page session={session} search={search} />,
    }),
  }),
  component: RegisteredRouteLeaf,
  pendingComponent: RouteAccessPending,
});
function Page({
  session,
  search,
}: {
  session: WebSessionDependency;
  search: ReturnType<typeof quotaSearch>;
}) {
  const navigate = Route.useNavigate();
  return (
    <QuotasPage
      session={session}
      search={search}
      onChange={(next) => void navigate({ search: next, replace: true })}
    />
  );
}
