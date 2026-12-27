import { createFileRoute } from "@tanstack/react-router";
import { PrintList, PrintRoute } from "@/features/print/print-route";
import { validateTemplateSearch } from "@/features/print/templates/template-search";
import { requireRegisteredRouteAccess } from "@/routes/-shared/access";
import {
  defineRegisteredPage,
  preloadRegisteredRoutePage,
  RegisteredRouteLeaf,
} from "@/routes/-shared/registered-page";
import { RouteAccessPending } from "@/routes/-shared/status";
export const Route = createFileRoute("/_authenticated/(print)/print/templates/")({
  validateSearch: validateTemplateSearch,
  staticData: { routeKey: "PrintTemplates" },
  beforeLoad: async ({ context, location, params, search }) => ({
    ...(await preloadRegisteredRoutePage(
      requireRegisteredRouteAccess(context, location, "PrintTemplates"),
      PrintList,
    )),
    registeredPage: defineRegisteredPage({
      routeKey: "PrintTemplates",
      cacheParams: params,
      render: ({ session }) => (
        <PrintRoute session={session} space="organization" search={search} />
      ),
    }),
  }),
  component: RegisteredRouteLeaf,
  pendingComponent: RouteAccessPending,
});
