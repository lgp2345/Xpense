import { createFileRoute } from "@tanstack/react-router";
import {
  creationIntent,
  PrintDesigner,
  PrintRoute,
  validateCopySearch,
} from "@/features/print/print-route";

import { requireRegisteredRouteAccess } from "@/routes/-shared/access";
import {
  defineRegisteredPage,
  preloadRegisteredRoutePage,
  RegisteredRouteLeaf,
} from "@/routes/-shared/registered-page";
import { RouteAccessPending } from "@/routes/-shared/status";
export const Route = createFileRoute("/_authenticated/(print)/print/templates/new")({
  validateSearch: validateCopySearch,
  staticData: { routeKey: "PrintTemplateCreate" },
  beforeLoad: async ({ context, location, params, search }) => ({
    ...(await preloadRegisteredRoutePage(
      requireRegisteredRouteAccess(context, location, "PrintTemplateCreate"),
      PrintDesigner,
    )),
    registeredPage: defineRegisteredPage({
      routeKey: "PrintTemplateCreate",
      cacheParams: params,
      render: ({ session }) => (
        <PrintRoute session={session} space="organization" initial={creationIntent(search)} />
      ),
    }),
  }),
  component: RegisteredRouteLeaf,
  pendingComponent: RouteAccessPending,
});
