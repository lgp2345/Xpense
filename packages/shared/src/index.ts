import { z } from "zod";

export const APP_NAME = "Xpense";

export const API_ROUTES = {
  health: "/health",
  ready: "/ready",
  hello: "/foundation/hello",
} as const;

export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.literal("server"),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const ReadinessResponseSchema = z.object({
  ok: z.literal(true),
  service: z.literal("server"),
  database: z.literal("ready"),
});

export type ReadinessResponse = z.infer<typeof ReadinessResponseSchema>;

export const HelloResponseSchema = z.object({
  appName: z.literal(APP_NAME),
  message: z.string(),
});

export type HelloResponse = z.infer<typeof HelloResponseSchema>;

export function makeHelloMessage(): string {
  return `Hello from ${APP_NAME} API`;
}

export * from "./ai-billing.js";
export * from "./ai-chat.js";
export * from "./api-response.js";
export * from "./auth.js";
export * from "./currencies.js";
export * from "./menu.js";
export * from "./organizations.js";
export * from "./pagination.js";
export * from "./personal-bookkeeping.js";
export * from "./personal-bookkeeping-rules.js";
export * from "./print/background.js";
export { diffBindings } from "./print/binding-diff.js";
export { inspectDraft } from "./print/bindings.js";
export * from "./print/contracts.js";
export * from "./print/fields.js";
export { toInputs } from "./print/inputs.js";
export * from "./print/layout.js";
export * from "./print/limits.js";
export * from "./print/plugins.js";
export * from "./print/render.js";
export * from "./print/render-cases.js";
export * from "./print/runtime.js";
export * from "./print/samples.js";
export * from "./print/scenes.js";
export * from "./print/standard-templates.js";
export { previewColumn } from "./print/table-columns.js";
export {
  type PrintComponent,
  printFontName,
} from "./print/template-guard.js";
export * from "./rbac.js";
export * from "./rental.js";
export * from "./rental-bills.js";
export * from "./rental-cash.js";
export * from "./rental-charges.js";
export * from "./rental-contracts.js";
export * from "./rental-item-names.js";
export * from "./rental-period-bills.js";
export type {
  ListRentalPropertyBillingQuery,
  RentalBillingSpacePathNode,
  RentalPropertyBillingCandidate,
  RentalPropertyBillingPage,
  RentalPropertyUnpaidBill,
} from "./rental-property-billing.js";
export { rentalPropertyBillingPermissions } from "./rental-property-billing.js";
export * from "./rental-settlements.js";
export * from "./rental-tenants.js";
export * from "./system-logs.js";
