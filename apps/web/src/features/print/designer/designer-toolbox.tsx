import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ManagementApi } from "@/services/print-api";
import type { PanelProps } from "./field-reference";
import { FieldReference } from "./field-reference";
import { TableMappings } from "./table-mappings";
import { TemplateSwitcher } from "./template-switcher";
export function DesignerToolbox({
  panel,
  api,
  contextKey,
  failed,
  open,
  setOpen,
  mobile,
}: {
  panel: PanelProps;
  api: ManagementApi;
  contextKey: string;
  failed: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  mobile: boolean;
}) {
  const { session, issues } = panel;
  const { rights } = session;
  const sidebar = (
    <Tabs defaultValue="fields" className="h-full min-h-0">
      <TabsList className="w-full">
        {rights.read && <TabsTrigger value="list">模板</TabsTrigger>}
        <TabsTrigger value="fields">字段</TabsTrigger>
        <TabsTrigger value="mapping">映射{issues.length ? ` (${issues.length})` : ""}</TabsTrigger>
      </TabsList>
      {rights.read && (
        <TabsContent value="list" className="min-h-0 overflow-auto">
          <TemplateSwitcher session={session} api={api} contextKey={contextKey} />
        </TabsContent>
      )}
      <TabsContent value="fields" className="min-h-0 overflow-auto">
        {failed && <p role="alert">字段加载失败，已显示内置字段</p>}
        <FieldReference {...panel} />
      </TabsContent>
      <TabsContent value="mapping" className="min-h-0 overflow-auto">
        <TableMappings {...panel} />
      </TabsContent>
    </Tabs>
  );
  return mobile ? (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="left" className="p-4">
        <SheetHeader>
          <SheetTitle>工具箱</SheetTitle>
        </SheetHeader>
        {sidebar}
      </SheetContent>
    </Sheet>
  ) : (
    open && (
      <aside
        aria-label="工具箱"
        className="absolute inset-y-0 left-0 z-10 w-80 shrink-0 rounded-md border bg-background p-3 shadow-lg @min-[1100px]:static @min-[1100px]:border-0 @min-[1100px]:p-0 @min-[1100px]:shadow-none"
      >
        {sidebar}
      </aside>
    )
  );
}
