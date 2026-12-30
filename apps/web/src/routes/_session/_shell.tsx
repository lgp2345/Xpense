import { createFileRoute, Outlet, useMatchRoute } from "@tanstack/react-router";

import { AuthenticatedLayout } from "@/components/layout/authenticated-layout";

export const Route = createFileRoute("/_session/_shell")({
  component: SessionShellLayout,
});

function SessionShellLayout() {
  const { session } = Route.useRouteContext();

  const matchRoute = useMatchRoute();
  if (
    matchRoute({ to: "/platform/print/templates/new" }) ||
    matchRoute({ to: "/platform/print/templates/$templateId" })
  )
    return <Outlet />;

  return <AuthenticatedLayout requiresMenuBootstrap={false} session={session} />;
}
