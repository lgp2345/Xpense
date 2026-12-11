import { createFileRoute } from "@tanstack/react-router";
import { LogPage, requireLogAccess } from "@/features/system-logs/log-list";
export const Route = createFileRoute("/_session/_shell/platform/logs/request")({
  beforeLoad: ({ context, location }) => requireLogAccess(context, location),
  component: Page,
});
function Page() {
  const { session } = Route.useRouteContext();
  return <LogPage session={session} category="request" />;
}
