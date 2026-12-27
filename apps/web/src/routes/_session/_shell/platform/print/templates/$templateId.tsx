import { createFileRoute } from "@tanstack/react-router";
import { PrintRoute, requirePlatformPrintAccess } from "@/features/print/print-route";

export const Route = createFileRoute("/_session/_shell/platform/print/templates/$templateId")({
  beforeLoad: ({ context, location }) => requirePlatformPrintAccess(context, location),
  component: Page,
});
function Page() {
  const { session } = Route.useRouteContext();
  const params = Route.useParams();
  return (
    <PrintRoute
      session={session}
      space="platform"
      initial={{ mode: "open", id: params.templateId }}
    />
  );
}
