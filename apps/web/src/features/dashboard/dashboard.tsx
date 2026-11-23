import { personalToday } from "@xpense/shared";
import { Building2, CalendarDays, NotebookPen } from "lucide-react";
import { useStore } from "zustand";
import type { WebSessionDependency } from "@/services/web-session";
import { PersonalOverview } from "./personal-overview";
import { BillOverview, ExpiringContracts } from "./rental-overview";

export function Dashboard({ session }: { session: WebSessionDependency }) {
  const userId = useStore(
    session.authStore,
    (s) => s.status === "authenticated" && s.currentUser?.id,
  );
  const organization = useStore(session.authStore, (s) => s.currentOrganization);
  const permissions = useStore(session.authStore, (s) => s.permissions);
  const bills = permissions.includes("rental_bills:read");
  const contracts = permissions.includes("rental_contracts:read");
  const month = personalToday(new Date()).slice(0, 7);
  return (
    <main className="@container mx-auto w-full max-w-7xl min-w-0 space-y-6 p-4 sm:p-6 lg:p-8">
      <h1 className="text-2xl font-bold tracking-tight">仪表盘</h1>
      {userId && (
        <section aria-labelledby="dashboard-personal" className="space-y-3">
          <header className="flex items-center gap-2">
            <NotebookPen aria-hidden="true" className="size-4 text-foreground" />
            <h2 id="dashboard-personal" className="text-base font-semibold">
              个人记账
            </h2>
            <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
              <CalendarDays aria-hidden="true" className="size-3.5" />
              {month.replace("-", " 年 ")} 月
            </span>
          </header>
          <PersonalOverview api={session.personalBookkeepingApi} userId={userId} month={month} />
        </section>
      )}
      {userId && organization && (bills || contracts) && (
        <section aria-labelledby="dashboard-rental" className="space-y-3">
          <header className="flex flex-wrap items-center gap-2">
            <Building2 aria-hidden="true" className="size-4 text-foreground" />
            <h2 id="dashboard-rental" className="text-base font-semibold">
              租赁管理
            </h2>
            <span className="ml-auto break-all text-sm text-muted-foreground">
              {organization.name}
            </span>
          </header>
          <div
            className={
              bills && contracts ? "grid min-w-0 gap-4 @3xl:grid-cols-2" : "grid min-w-0 gap-4"
            }
          >
            {bills && <BillOverview api={session.rentalBillsApi} organization={organization} />}
            {contracts && (
              <ExpiringContracts api={session.rentalApi} organizationId={organization.id} />
            )}
          </div>
        </section>
      )}
    </main>
  );
}
