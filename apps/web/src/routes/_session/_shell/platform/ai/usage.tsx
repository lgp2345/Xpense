import { createFileRoute } from "@tanstack/react-router";
import { reportSearch } from "@/features/ai-billing/billing-search";
import { PlatformUsagePage } from "@/features/ai-billing/platform/usage-page";
import { requirePlatformRouteAccess } from "@/routes/-shared/access";
export const Route = createFileRoute("/_session/_shell/platform/ai/usage")({
  validateSearch: reportSearch,
  beforeLoad: ({ context, location }) => requirePlatformRouteAccess(context, location),
  component: Page,
});
function Page() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <PlatformUsagePage
      session={session}
      search={search}
      onChange={(next) => void navigate({ search: next, replace: true })}
    />
  );
}
