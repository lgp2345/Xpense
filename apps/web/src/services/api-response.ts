import { API_CODES, isApiResponse } from "@xpense/shared";
import axios, {
  type AxiosError,
  AxiosHeaders,
  type AxiosInstance,
  type AxiosResponse,
} from "axios";
import { ApiError, apiErrorMessage } from "./api-error";

function validId(value: unknown): string | undefined {
  return typeof value === "string" && /^[A-Za-z0-9._:-]{1,128}$/.test(value) ? value : undefined;
}
export function responseRequestId(
  response: AxiosResponse | undefined,
  payload: unknown = response?.data,
): string | undefined {
  const headers = response?.headers;
  const header = (key: string) =>
    validId(
      headers instanceof AxiosHeaders
        ? headers.get(key)
        : Object.entries(headers ?? {}).find(([name]) => name.toLowerCase() === key)?.[1],
    );
  const body =
    payload && typeof payload === "object" && "traceId" in payload
      ? validId(payload.traceId)
      : undefined;
  return header("x-trace-id") ?? body ?? header("x-request-id");
}
function codeForHttpStatus(status: number): string {
  switch (status) {
    case 400:
      return API_CODES.validationFailed;
    case 401:
      return API_CODES.unauthenticated;
    case 403:
      return API_CODES.forbidden;
    case 404:
      return API_CODES.notFound;
    case 409:
      return API_CODES.conflict;
    case 429:
      return API_CODES.tooManyRequests;
    case 503:
      return API_CODES.serviceUnavailable;
    default:
      return API_CODES.internalError;
  }
}

async function errorPayload(data: unknown) {
  if (!(data instanceof Blob) || data.size > 1048576) return null;
  try {
    return JSON.parse(await data.text()) as unknown;
  } catch {
    return null;
  }
}

/** 统一解包响应和错误，优先复制本次调用的追踪编号，兼容旧服务端请求编号。 */
export function configureApiResponse(instance: AxiosInstance): void {
  instance.interceptors.response.use(
    async (response) => {
      if (
        response.config.responseType === "stream" &&
        String(response.headers["content-type"]).includes("application/x-ndjson")
      )
        return response;
      const pdf = response.config.responseType === "blob";
      if (pdf) {
        const type = String(
          response.headers instanceof AxiosHeaders
            ? response.headers.getContentType()
            : Object.entries(response.headers).find(
                ([key]) => key.toLowerCase() === "content-type",
              )?.[1],
        )
          .split(";")[0]
          ?.trim()
          .toLowerCase();
        const blob = response.data;
        if (
          type === "application/pdf" &&
          blob instanceof Blob &&
          (await blob.slice(0, 5).text()) === "%PDF-"
        )
          return response;
      }
      const payload = pdf ? await errorPayload(response.data) : response.data;
      const requestId = responseRequestId(response, payload);
      if (!isApiResponse(payload) || (pdf && payload.code === API_CODES.ok)) {
        return Promise.reject(
          new ApiError(
            response.status,
            API_CODES.internalError,
            "服务端响应格式异常",
            undefined,
            requestId,
          ),
        );
      }
      if (payload.code === API_CODES.ok) {
        response.data = payload.data;
        return response;
      }
      return Promise.reject(
        new ApiError(
          response.status,
          payload.code,
          apiErrorMessage(response.status, payload.code, payload.message),
          pdf ? undefined : payload.data,
          requestId,
        ),
      );
    },
    async (error: unknown) => {
      if (axios.isCancel(error)) return Promise.reject(error);
      const axiosError = error as AxiosError;
      const status = axiosError.response?.status ?? 0;
      const data = axiosError.response?.data;
      const pdf = axiosError.config?.responseType === "blob";
      const payload = pdf
        ? await errorPayload(data)
        : axiosError.config?.responseType === "stream" && data instanceof ReadableStream
          ? await new Response(data).json().catch(() => null)
          : data;
      const code = isApiResponse(payload) ? payload.code : codeForHttpStatus(status);
      const message = isApiResponse(payload) ? payload.message : "请求失败，请稍后重试";
      return Promise.reject(
        new ApiError(
          status,
          code,
          apiErrorMessage(status, code, message),
          !pdf && isApiResponse(payload) ? payload.data : undefined,
          responseRequestId(axiosError.response, payload),
        ),
      );
    },
  );
}
