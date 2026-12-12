import { createFileRoute } from "@tanstack/react-router";
import { LogPage } from "@/features/system-logs/log-list";
import { requirePlatformRouteAccess } from "@/routes/-shared/access";
export const Route = createFileRoute("/_session/_shell/platform/logs/request")({
  beforeLoad: ({ context, location }) => requirePlatformRouteAccess(context, location),
  component: Page,
});
function Page() {
  const { session } = Route.useRouteContext();
  return <LogPage session={session} category="request" />;
}
