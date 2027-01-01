import { createFileRoute } from "@tanstack/react-router";
import { subscriptionSearch } from "@/features/ai-billing/billing-search";
import { SubscriptionsPage } from "@/features/ai-billing/platform/subscriptions-page";
import { requirePlatformRouteAccess } from "@/routes/-shared/access";
export const Route = createFileRoute("/_session/_shell/platform/ai/subscriptions")({
  validateSearch: subscriptionSearch,
  beforeLoad: ({ context, location }) => requirePlatformRouteAccess(context, location),
  component: Page,
});
function Page() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <SubscriptionsPage
      session={session}
      search={search}
      onChange={(next) => void navigate({ search: next, replace: true })}
    />
  );
}
