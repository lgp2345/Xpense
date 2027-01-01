import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { usageSearch } from "@/features/ai-billing/billing-search";
import { requireRegisteredRouteAccess } from "@/routes/-shared/access";
import {
  defineRegisteredPage,
  preloadRegisteredRoutePage,
  RegisteredRouteLeaf,
} from "@/routes/-shared/registered-page";
import { RouteAccessPending } from "@/routes/-shared/status";
import type { WebSessionDependency } from "@/services/web-session";

const UsageDetailsPage = lazyRouteComponent(
  () => import("@/features/ai-billing/usage-details-page"),
  "UsageDetailsPage",
);
export const Route = createFileRoute("/_authenticated/(ai)/ai-usage/details")({
  staticData: { routeKey: "AiUsageDetails" },
  validateSearch: usageSearch,
  beforeLoad: async ({ context, location, params, search }) => ({
    ...(await preloadRegisteredRoutePage(
      requireRegisteredRouteAccess(context, location, "AiUsageDetails"),
      UsageDetailsPage,
    )),
    registeredPage: defineRegisteredPage({
      routeKey: "AiUsageDetails",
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
  search: ReturnType<typeof usageSearch>;
}) {
  const navigate = Route.useNavigate();
  return (
    <UsageDetailsPage
      session={session}
      search={search}
      onChange={(next) => void navigate({ search: next, replace: true })}
    />
  );
}
