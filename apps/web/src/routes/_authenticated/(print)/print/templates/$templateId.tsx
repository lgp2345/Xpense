import { createFileRoute } from "@tanstack/react-router";
import { PrintDesigner, PrintRoute } from "@/features/print/print-route";

import { requireRegisteredRouteAccess } from "@/routes/-shared/access";
import {
  defineRegisteredPage,
  preloadRegisteredRoutePage,
  RegisteredRouteLeaf,
} from "@/routes/-shared/registered-page";
import { RouteAccessPending } from "@/routes/-shared/status";
export const Route = createFileRoute("/_authenticated/(print)/print/templates/$templateId")({
  staticData: { routeKey: "PrintTemplateDesigner" },
  beforeLoad: async ({ context, location, params }) => ({
    ...(await preloadRegisteredRoutePage(
      requireRegisteredRouteAccess(context, location, "PrintTemplateDesigner"),
      PrintDesigner,
    )),
    registeredPage: defineRegisteredPage({
      routeKey: "PrintTemplateDesigner",
      cacheParams: params,
      render: ({ session }) => (
        <PrintRoute
          session={session}
          space="organization"
          initial={{ mode: "open", id: params.templateId }}
        />
      ),
    }),
  }),
  component: RegisteredRouteLeaf,
  pendingComponent: RouteAccessPending,
});
