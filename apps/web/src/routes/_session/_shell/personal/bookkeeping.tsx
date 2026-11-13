import { createFileRoute } from "@tanstack/react-router";
import { PersonalBookkeepingPage } from "@/features/personal-bookkeeping/personal-bookkeeping-page";
import { normalizePersonalBookkeepingSearch } from "@/features/personal-bookkeeping/personal-bookkeeping-search";
export const Route = createFileRoute("/_session/_shell/personal/bookkeeping")({
  validateSearch: (search) => normalizePersonalBookkeepingSearch(search),
  component: PersonalBookkeepingRoute,
});
function PersonalBookkeepingRoute() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <PersonalBookkeepingPage
      session={session}
      search={search}
      onSearchChange={(patch) =>
        void navigate({
          search: () =>
            normalizePersonalBookkeepingSearch({
              ...search,
              dateFrom: search.dateFrom ?? "",
              dateTo: search.dateTo ?? "",
              ...patch,
            }),
        })
      }
    />
  );
}
