import { createFileRoute } from "@tanstack/react-router";
import { quotaSearch } from "@/features/ai-billing/billing-search";
import { PaymentsPage } from "@/features/ai-billing/platform/payments-page";
import { requirePlatformRouteAccess } from "@/routes/-shared/access";
export const Route = createFileRoute("/_session/_shell/platform/ai/payments")({
  validateSearch: quotaSearch,
  beforeLoad: ({ context, location }) => requirePlatformRouteAccess(context, location),
  component: Page,
});
function Page() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <PaymentsPage
      session={session}
      search={search}
      onChange={(next) => void navigate({ search: next, replace: true })}
    />
  );
}
