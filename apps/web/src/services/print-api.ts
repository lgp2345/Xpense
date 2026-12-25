import type {
  ReceiptRequest,
  ReceiptResult,
  TemplateRequest,
  TemplateResult,
} from "@xpense/shared";
import type { ApiClient } from "./api-client";
export function createPrintApi(client: ApiClient) {
  return {
    templates: (input: TemplateRequest) => client.post<TemplateResult>("/print/templates", input),
    receipt: (input: ReceiptRequest) => client.post<ReceiptResult>("/print/receipts", input),
  };
}
export type PrintApi = ReturnType<typeof createPrintApi>;
