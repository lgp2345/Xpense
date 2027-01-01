import { createFileRoute } from "@tanstack/react-router";
import { priceSearch } from "@/features/ai-billing/billing-search";
import { PricesPage } from "@/features/ai-billing/platform/prices-page";
import { requirePlatformRouteAccess } from "@/routes/-shared/access";
export const Route = createFileRoute("/_session/_shell/platform/ai/prices")({
  validateSearch: priceSearch,
  beforeLoad: ({ context, location }) => requirePlatformRouteAccess(context, location),
  component: Page,
});
function Page() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <PricesPage
      session={session}
      search={search}
      onChange={(next) => void navigate({ search: next, replace: true })}
    />
  );
}
