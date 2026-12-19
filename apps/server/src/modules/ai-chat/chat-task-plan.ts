import { BadRequestException, ConflictException } from "@nestjs/common";
import { chatAssetActions, chatBusinessActions } from "@xpense/shared";
import { z } from "zod";
import type { StepError } from "./chat-tool-errors.js";
export const independentReads = new Set([
  "list_personal_entries",
  "personal_monthly",
  "list_properties",
  "list_bills",
  "list_tenants",
  "list_available_spaces",
]);
const registered = new Set([
  ...independentReads,
  ...chatAssetActions,
  ...chatBusinessActions,
  "entry.create",
  "entry.update",
  "entry.delete",
]);
const id = z.string().min(1).max(256);
const step = z.strictObject({
  id,
  action: id,
  values: z.record(z.string(), z.unknown()).default({}),
  after: z.array(id).default([]),
  refs: z.record(z.string(), id).default({}),
});
const input = z.strictObject({ steps: z.array(step).min(1) });
export type PlanInput = z.input<typeof input>;
export type Step = z.output<typeof step> & {
  state: "waiting" | "running" | "done" | "failed";
  resultId?: string;
  error?: StepError;
};
export type TaskPlan = { steps: Step[] };
const links: Record<string, Record<string, string[]>> = {
  "contract.confirm": { id: ["contract.draft", "contract.renew"] },
  "bill.period": { contractId: ["contract.confirm"] },
  "bill.deposit": { contractId: ["contract.confirm"] },
  "space.create": { propertyId: ["property.create", "property.copy"] },
  "entry.update": { id: ["entry.create"] },
};
export function buildPlan(request: unknown): TaskPlan {
  const parsed = input.safeParse(request);
  const invalid = () => new BadRequestException("任务步骤或依赖无效");
  if (!parsed.success) throw invalid();
  const steps: Step[] = parsed.data.steps.map((s) => ({ ...s, state: "waiting" }));
  const byId = new Map(steps.map((s) => [s.id, s]));
  if (byId.size !== steps.length) throw invalid();
  const visited = new Set<string>();
  for (const s of steps) {
    if (!registered.has(s.action) || s.after.some((k) => !byId.has(k))) throw invalid();
    for (const [field, key] of Object.entries(s.refs)) {
      const source = byId.get(key);
      const rule = links[s.action];
      if (
        !source ||
        !s.after.includes(key) ||
        !rule ||
        !Object.hasOwn(rule, field) ||
        !rule[field]?.includes(source.action) ||
        Object.hasOwn(s.values, field)
      )
        throw invalid();
    }
  }
  while (visited.size < steps.length) {
    const size = visited.size;
    for (const s of steps) if (s.after.every((k) => visited.has(k))) visited.add(s.id);
    if (size === visited.size) throw invalid();
  }
  return { steps };
}
export function readySteps({ steps }: TaskPlan) {
  const done = new Set(steps.filter((s) => s.state === "done").map((s) => s.id));
  const candidates = steps.filter(
    (s) => s.state === "waiting" && s.after.every((k) => done.has(k)),
  );
  const reads = candidates.filter((s) => independentReads.has(s.action));
  if (reads.length) return reads.map((s) => s.id);
  if (steps.some((s) => s.state === "running")) return [];
  return candidates.slice(0, 1).map((s) => s.id);
}
export function retryStep(plan: TaskPlan, id: string) {
  const s = plan.steps.find((s) => s.id === id);
  if (s?.state !== "failed" || s.error?.action !== "retry")
    throw new ConflictException("该步骤不能直接重试");
  s.state = "waiting";
  delete s.error;
}
export function reviseStep(plan: TaskPlan, id: string, patch: Record<string, unknown>) {
  const s = plan.steps.find((s) => s.id === id);
  if (!s || Object.keys(patch).some((k) => Object.hasOwn(s.refs, k)))
    throw new ConflictException("不能修改关联字段");
  const affected = new Set([id]);
  for (let n = 0; n < plan.steps.length; n++)
    for (const item of plan.steps)
      if (item.after.some((k) => affected.has(k))) affected.add(item.id);
  const changed = plan.steps.filter((item) => affected.has(item.id));
  if (
    changed.some(
      (item) =>
        item.state === "running" || item.state === "done" || item.error?.action === "verify",
    )
  )
    throw new ConflictException("请核实已执行的步骤");
  s.values = { ...s.values, ...patch };
  for (const item of changed) {
    item.state = "waiting";
    delete item.error;
  }
}
