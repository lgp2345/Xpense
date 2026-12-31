import { createFileRoute } from "@tanstack/react-router";
import { callSearch } from "@/features/ai-billing/billing-search";
import { CallsPage } from "@/features/ai-billing/platform/calls-page";
import { requirePlatformRouteAccess } from "@/routes/-shared/access";
export const Route = createFileRoute("/_session/_shell/platform/ai/calls")({
  validateSearch: callSearch,
  beforeLoad: ({ context, location }) => requirePlatformRouteAccess(context, location),
  component: Page,
});
function Page() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <CallsPage
      session={session}
      search={search}
      onChange={(next) => void navigate({ search: next, replace: true })}
    />
  );
}
