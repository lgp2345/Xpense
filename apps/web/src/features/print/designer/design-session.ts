import { type PrintDraft, printDraftSchema, type WriteResult } from "@xpense/shared";
import type { ManagementApi } from "@/services/print-api";
import type { TemplateRights } from "../templates/template-list-page";
export type DesignIntent =
  | { mode: "new" }
  | { mode: "open"; id: string }
  | ({ mode: "copy" } & WriteResult);
export type DesignDocument = {
  draft: PrintDraft;
  mode: "new" | "copy" | "view" | "edit";
  saved?: WriteResult;
  canCopy?: boolean;
  source?: WriteResult;
};
export function blankDesign(): DesignDocument {
  return {
    mode: "new",
    draft: {
      name: "",
      sceneCode: "rental.bill.collection",
      sortOrder: 0,
      remark: null,
      isDefault: false,
      enabled: false,
      template: { basePdf: { width: 241, height: 140, padding: [5, 5, 5, 5] }, schemas: [[]] },
      fieldBindings: { tables: {} },
      paginationSettings: {
        overflow: "auto",
        showPageNumber: true,
        repeatHead: true,
        signatures: { names: [], mode: "last" },
        totals: { names: [], mode: "last" },
      },
    },
  };
}
export async function loadDesign(
  api: Pick<ManagementApi, "detail">,
  intent: DesignIntent,
  rights: TemplateRights,
  signal?: AbortSignal,
): Promise<DesignDocument> {
  if (intent.mode !== "open" && !rights.create) throw Error("没有新增权限");
  if (intent.mode === "new") return blankDesign();
  if (!rights.read) throw Error("没有查看权限");
  const result = await api.detail(intent.id, signal);
  const draft = printDraftSchema.strip().parse(result);
  const saved = { id: result.id, version: result.version };
  if (intent.mode === "copy") {
    if (result.version !== intent.version) throw Error("来源版本已变化，请刷新后复制");
    if (!result.capabilities.canCopy) throw Error("没有复制权限");
    return {
      mode: "copy",
      source: saved,
      draft: {
        ...draft,
        name: `${draft.name}（副本）`,
        enabled: false,
        isDefault: false,
        sortOrder: 0,
      },
    };
  }
  return {
    draft,
    saved,
    canCopy: result.capabilities.canCopy,
    mode: rights.update && result.capabilities.canUpdate ? "edit" : "view",
  };
}
