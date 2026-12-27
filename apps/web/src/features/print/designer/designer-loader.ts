import { type PrintDraft, printTemplateSchema } from "@xpense/shared";
import { loadDesigner } from "./browser-runtime";
import { reconcileDraft } from "./table-mappings";
import type { DesignSession } from "./use-design-session";
export type DesignerHandle = {
  getDraft: () => PrintDraft;
  destroy: () => void;
  update: (session: DesignSession) => void;
};
export async function mountDesigner(
  host: HTMLElement,
  session: DesignSession,
  onSave?: () => void,
  signal?: AbortSignal,
): Promise<DesignerHandle> {
  const mount = await loadDesigner();
  if (signal?.aborted) throw new DOMException("已取消挂载", "AbortError");
  let current = session;
  let draft = current.draft;
  let syncing = false;
  let disposed = false;
  const designer = mount({ domContainer: host, template: structuredClone(draft.template) });
  function read(input: ReturnType<typeof designer.getTemplate>, event = false) {
    const template = printTemplateSchema.parse({ basePdf: input.basePdf, schemas: input.schemas });
    const identical = JSON.stringify(template) === JSON.stringify(draft.template);
    if (identical && !event) return draft;
    const next = reconcileDraft(draft, { ...draft, template }, event && identical);
    if (identical && JSON.stringify(next.fieldBindings) === JSON.stringify(draft.fieldBindings))
      return draft;
    draft = next;
    current.change(draft);
    return draft;
  }
  designer.onChangeTemplate((template) => {
    if (!syncing && !disposed) read(template, true);
  });
  designer.onSaveTemplate((template) => {
    if (!disposed && !syncing) {
      read(template);
      onSave?.();
    }
  });
  return {
    getDraft: () => read(designer.getTemplate()),
    update(next) {
      current = next;
      const changed = JSON.stringify(draft.template) !== JSON.stringify(next.draft.template);
      draft = next.draft;
      if (!changed || disposed || !printTemplateSchema.safeParse(draft.template).success) return;
      syncing = true;
      try {
        designer.updateTemplate(structuredClone(draft.template));
      } finally {
        syncing = false;
      }
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      designer.destroy();
    },
  };
}
