import type { AvailableTemplate, SceneCode } from "@xpense/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/services/api-error";
import type { PrintApi } from "@/services/print-api";
export type PrintTarget = { businessId: string; sceneCode: SceneCode; billNumber: string };
export type PreviewOptions = {
  api: Pick<PrintApi, "available" | "preview">;
  target: PrintTarget;
  authorized: boolean;
  contextKey: string;
};
function failure(error: unknown) {
  if (!(error instanceof ApiError)) return "加载失败，请稍后重试";
  return error.requestId ? `${error.message}（追踪编号 ${error.requestId}）` : error.message;
}
export function usePrintPreview({
  api,
  target: { businessId, sceneCode },
  authorized,
  contextKey,
}: PreviewOptions) {
  const identity = JSON.stringify([contextKey, businessId, sceneCode, authorized]);
  const [choices, setChoices] = useState<AvailableTemplate[]>([]);
  const [preferred, setPreferred] = useState<string>();
  const [selected, setSelected] = useState<AvailableTemplate>();
  const [version, setVersion] = useState(0);
  const [request, setRequest] = useState({ page: 1, identity });
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const [listError, setListError] = useState("");
  const [file, setFile] = useState<{ identity: string; url: string; version: number }>();
  const listSequence = useRef(0);
  const fileSequence = useRef(0);
  const previousIdentity = useRef(identity);
  const automatic = useRef(true);
  const retryList = useCallback(() => setRequest({ page: 1, identity }), [identity]);
  if (request.identity !== identity) {
    setChoices([]);
    setSelected(undefined);
    setFile(undefined);
    setRequest({ page: 1, identity });
    setProblem("");
    setMore(false);
    setLoading(true);
  }
  useEffect(() => {
    if (!authorized) return;
    const { page } = request;
    if (request.identity !== previousIdentity.current) {
      previousIdentity.current = request.identity;
      automatic.current = true;
    }
    const controller = new AbortController();
    const seq = ++listSequence.current;
    setLoading(true);
    setListError("");
    api
      .available({ businessId, sceneCode, page, pageSize: 20 }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || seq !== listSequence.current) return;
        const preferred = result.preferredTemplate;
        setPreferred(preferred?.id);
        setChoices((old) => {
          const items = new Map<string, AvailableTemplate>();
          if (preferred) items.set(preferred.id, preferred);
          if (page > 1) for (const item of old) items.set(item.id, item);
          for (const item of result.items) items.set(item.id, item);
          return [...items.values()];
        });
        setMore(page * 20 < result.total);
        if (automatic.current) {
          automatic.current = false;
          setSelected(preferred ?? result.items[0]);
        }
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setListError(failure(error));
        if (error instanceof ApiError && error.status === 403) {
          setChoices([]);
          setSelected(undefined);
          setMore(false);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [api, businessId, sceneCode, authorized, request]);
  useEffect(() => {
    if (!authorized || !selected) return;
    const controller = new AbortController();
    const seq = ++fileSequence.current;
    let url: string | undefined;
    setProblem("");
    api
      .preview(
        { businessId, sceneCode, templateId: selected.id, expectedVersion: selected.version },
        controller.signal,
      )
      .then((blob) => {
        if (controller.signal.aborted || seq !== fileSequence.current) return;
        url = URL.createObjectURL(blob);
        setFile({ identity, url, version });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && [403, 404, 409].includes(error.status)) {
          setSelected(undefined);
          setChoices([]);
          setMore(false);
          if (error.status !== 403) retryList();
        }
        setProblem(failure(error));
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, authorized, identity, businessId, sceneCode, selected, version, retryList]);
  function choose(id: string) {
    setSelected(choices.find((c) => c.id === id));
    setVersion((n) => n + 1);
    setProblem("");
  }
  return {
    choices,
    preferred,
    selected,
    choose,
    loading,
    problem,
    listError,
    retryList,
    more,
    loadMore: () => setRequest((last) => ({ ...last, page: last.page + 1 })),
    url:
      authorized && selected && file?.identity === identity && file.version === version
        ? file.url
        : null,
  };
}
