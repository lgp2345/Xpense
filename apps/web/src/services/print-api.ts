import type {
  AvailablePage,
  AvailableQuery,
  CreateTemplate,
  DeleteTemplate,
  FieldDef,
  ListQuery,
  PreviewRequest,
  SceneCode,
  SceneSummary,
  Space,
  TemplateDetail,
  TemplatePage,
  UpdateTemplate,
  WriteResult,
} from "@xpense/shared";
import type { ApiClient } from "./api-client";

function params(values: Record<string, unknown>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== "") query.set(key, String(value));
  return query.toString();
}
export function createPrintApi(client: Pick<ApiClient, "get" | "post" | "postPdf">) {
  function manage(space: Space) {
    const prefix = space === "platform" ? "/platform/print" : "/print";
    const get = <T>(path: string, signal?: AbortSignal) =>
      client.get<T>(prefix + path, { signal, errorFeedback: "ignore" });
    return {
      scenes: (signal?: AbortSignal) => get<SceneSummary[]>("/scenes/list", signal),
      fields: (sceneCode: SceneCode, signal?: AbortSignal) =>
        get<FieldDef[]>(`/scenes/fields?${params({ sceneCode })}`, signal),
      list: (
        { page, pageSize, name, moduleCode, sceneCode, enabled }: ListQuery,
        signal?: AbortSignal,
      ) =>
        get<TemplatePage>(
          `/templates/list?${params({ page, pageSize, name, moduleCode, sceneCode, enabled })}`,
          signal,
        ),
      detail: (id: string, signal?: AbortSignal) =>
        get<TemplateDetail>(`/templates/detail?${params({ id })}`, signal),
      create: (input: CreateTemplate) =>
        client.post<WriteResult>(`${prefix}/templates/create`, input),
      update: (input: UpdateTemplate) =>
        client.post<WriteResult>(`${prefix}/templates/update`, input),
      delete: (input: DeleteTemplate) =>
        client.post<WriteResult>(`${prefix}/templates/delete`, input),
    };
  }
  return {
    manage,
    available: ({ businessId, sceneCode, page, pageSize }: AvailableQuery, signal: AbortSignal) =>
      client.get<AvailablePage>(
        `/print/templates/available?${params({ businessId, sceneCode, page, pageSize })}`,
        { signal, errorFeedback: "ignore", retry: false },
      ),
    preview: (
      { businessId, sceneCode, templateId, expectedVersion }: PreviewRequest,
      signal: AbortSignal,
    ) =>
      client.postPdf(
        "/print/preview",
        { businessId, sceneCode, templateId, expectedVersion },
        { signal, errorFeedback: "ignore" },
      ),
  };
}
export type PrintApi = ReturnType<typeof createPrintApi>;
export type ManagementApi = ReturnType<PrintApi["manage"]>;
