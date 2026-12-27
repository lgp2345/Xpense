import { createFileRoute } from "@tanstack/react-router";
import { PrintRoute, requirePlatformPrintAccess } from "@/features/print/print-route";
import { validateTemplateSearch } from "@/features/print/templates/template-search";

export const Route = createFileRoute("/_session/_shell/platform/print/templates/")({
  validateSearch: validateTemplateSearch,
  beforeLoad: ({ context, location }) => requirePlatformPrintAccess(context, location),
  component: Page,
});
function Page() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  return <PrintRoute session={session} space="platform" search={search} />;
}
