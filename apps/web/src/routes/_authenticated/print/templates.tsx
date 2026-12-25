import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { requireRegisteredRouteAccess } from "@/routes/-shared/access";
import {
  defineRegisteredPage,
  preloadRegisteredRoutePage,
  RegisteredRouteLeaf,
} from "@/routes/-shared/registered-page";
import { RouteAccessPending } from "@/routes/-shared/status";

const Page = lazyRouteComponent(() => import("@/features/print/templates-page"), "TemplatesPage");
export const Route = createFileRoute("/_authenticated/print/templates")({
  staticData: { routeKey: "PrintTemplates" },
  beforeLoad: async ({ context, location, params }) => ({
    ...(await preloadRegisteredRoutePage(
      requireRegisteredRouteAccess(context, location, "PrintTemplates"),
      Page,
    )),
    registeredPage: defineRegisteredPage({
      routeKey: "PrintTemplates",
      cacheParams: params,
      render: ({ session }) => <Page session={session} />,
    }),
  }),
  component: RegisteredRouteLeaf,
  pendingComponent: RouteAccessPending,
});
