import { HttpException } from "@nestjs/common";
export type StepError = { code: string; action: "edit" | "retry" | "verify" | "stop" };
export function stepError(error: unknown, read: boolean): StepError {
  const status = error instanceof HttpException ? error.getStatus() : 0;
  if (status === 403 || status === 401) return { code: "forbidden", action: "stop" };
  if (status === 400 || status === 404) return { code: "invalid_input", action: "edit" };
  if (status === 409) return { code: "conflict", action: "retry" };
  return read
    ? { code: "read_failed", action: "retry" }
    : { code: "outcome_unknown", action: "verify" };
}
