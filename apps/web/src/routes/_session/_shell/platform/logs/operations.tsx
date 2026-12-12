import { createFileRoute } from "@tanstack/react-router";
import { OperationPage } from "@/features/system-logs/operation-page";
import { requirePlatformRouteAccess } from "@/routes/-shared/access";
export const Route = createFileRoute("/_session/_shell/platform/logs/operations")({
  beforeLoad: ({ context, location }) => requirePlatformRouteAccess(context, location),
  component: Page,
});
function Page() {
  const { session } = Route.useRouteContext();
  return <OperationPage session={session} />;
}
