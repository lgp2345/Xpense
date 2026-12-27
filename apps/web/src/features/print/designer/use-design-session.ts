import { inspectDraft, type PrintDraft, printDraftSchema, type WriteResult } from "@xpense/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/services/api-error";
import type { ManagementApi } from "@/services/print-api";
import { readDefault } from "../templates/template-actions";
import type { TemplateRights } from "../templates/template-list-page";
import { blankDesign, type DesignIntent, loadDesign } from "./design-session";
export type DesignSessionOptions = {
  initial: DesignIntent;
  api: ManagementApi;
  rights: TemplateRights;
  onSaved?: (result: WriteResult) => void;
};
export type DesignSession = ReturnType<typeof useDesignSession>;
export function useDesignSession({ api, rights, initial, onSaved }: DesignSessionOptions) {
  const [document, setDocument] = useState(blankDesign);
  const [draft, setDraft] = useState(document.draft);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [pending, setPending] = useState<DesignIntent>();
  const loadingRequest = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const dirty =
    JSON.stringify(draft) !== JSON.stringify(document.draft) || document.mode === "copy";
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const access = useRef(rights);
  access.current = rights;
  const load = useCallback(
    async (intent: DesignIntent) => {
      loadingRequest.current?.abort();
      const controller = new AbortController();
      loadingRequest.current = controller;
      setLoading(true);
      setError("");
      try {
        const next = await loadDesign(api, intent, access.current, controller.signal);
        if (controller.signal.aborted) return false;
        setDocument(next);
        setDraft(next.draft);
        setRevision((v) => v + 1);
        setConflict(false);
        return true;
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "加载模板失败");
        return false;
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [api],
  );
  const initialKey = JSON.stringify(initial);
  useEffect(() => {
    void load(JSON.parse(initialKey));
    return () => loadingRequest.current?.abort();
  }, [initialKey, load]);
  async function save(snapshot: PrintDraft = draft): Promise<WriteResult> {
    if (
      writing.current ||
      loading ||
      document.mode === "view" ||
      (document.saved ? !rights.update : !rights.create)
    )
      throw Error("当前无法保存");
    writing.current = true;
    setSaving(true);
    setError("");
    try {
      const parsed = printDraftSchema.safeParse(snapshot);
      if (!parsed.success) throw Error("请检查模板名称、纸张尺寸及设置");
      const value = parsed.data;
      if (!rights.update && (value.enabled || value.isDefault || value.sortOrder !== 0))
        throw Error("没有修改状态或排序的权限");
      const issue = inspectDraft(value).find(
        (i) => i.kind === "fatal" || value.enabled || value.isDefault,
      );
      if (issue) throw Error(`${issue.component}：${issue.reason}`);
      if (value.isDefault && !value.enabled) throw Error("请先启用模板");
      const input = value.isDefault
        ? { ...value, expectedDefault: await readDefault(api, value.sceneCode) }
        : value;
      const saved = document.saved
        ? await api.update({
            ...input,
            id: document.saved.id,
            expectedVersion: document.saved.version,
          })
        : await api.create({ ...input, ...(document.source ? { source: document.source } : {}) });
      setDocument({
        draft: value,
        canCopy: rights.read && rights.create,
        mode: rights.update ? "edit" : "view",
        saved,
      });
      setDraft(value);
      setConflict(false);
      onSaved?.(saved);
      return saved;
    } catch (e) {
      setConflict(e instanceof ApiError && e.status === 409);
      setError(e instanceof Error ? e.message : "保存失败");
      throw e;
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  async function navigate(intent: DesignIntent) {
    if (writing.current) return false;
    if (dirty) {
      setPending(intent);
      return false;
    }
    return load(intent);
  }
  async function proceed(persist: boolean, snapshot: PrintDraft = draft) {
    if (!pending) return false;
    if (persist)
      try {
        await save(snapshot);
      } catch {
        return false;
      }
    setPending(undefined);
    return load(pending);
  }
  return {
    draft,
    dirty,
    mode: document.mode,
    saved: document.saved,
    canCopy: rights.create && rights.read && document.canCopy,
    original: document.draft,
    ready: revision > 0,
    revision,
    loading,
    error,
    saving,
    pending,
    rights,
    status: saving ? "saving" : conflict ? "conflict" : dirty ? "dirty" : "clean",
    change: (next: PrintDraft) => {
      if (document.mode !== "view" && !writing.current) setDraft(next);
    },
    save,
    navigate,
    cancel: () => setPending(undefined),
    proceed,
  };
}
