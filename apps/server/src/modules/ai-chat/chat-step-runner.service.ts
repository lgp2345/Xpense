import {
  buildPlan,
  independentReads,
  readySteps,
  type Step,
  type TaskPlan,
} from "./chat-task-plan.js";
import { stepError } from "./chat-tool-errors.js";
/** 仅运行已就绪的一层。写入执行器由已授权的调用方提供。 */
export async function runReady(
  plan: TaskPlan,
  signal: AbortSignal,
  execute: (step: Step) => Promise<{ resultId?: string }>,
) {
  signal.throwIfAborted();
  const ready = new Set(readySteps(plan));
  await Promise.all(
    plan.steps
      .filter((s) => ready.has(s.id))
      .map(async (s) => {
        signal.throwIfAborted();
        const values = { ...s.values };
        for (const [field, id] of Object.entries(s.refs)) {
          const result = plan.steps.find((item) => item.id === id)?.resultId;
          if (!result) {
            s.state = "failed";
            s.error = { code: "missing_reference", action: "stop" };
            return;
          }
          values[field] = result;
        }
        s.state = "running";
        try {
          const result = await execute({ ...s, values });
          s.resultId = result.resultId;
          s.state = "done";
        } catch (error) {
          s.state = "failed";
          s.error = stepError(error, independentReads.has(s.action));
          signal.throwIfAborted();
        }
      }),
  );
}

export type ReadEffects = Array<() => Promise<void>>;
export async function runReadGroup<T extends { name: string; id: string }>(
  calls: T[],
  signal: AbortSignal,
  execute: (call: T, effects: ReadEffects) => Promise<unknown>,
) {
  const plan = buildPlan({ steps: calls.map((c) => ({ id: c.id, action: c.name })) });
  if (plan.steps.some((s) => !independentReads.has(s.action))) throw new Error("仅支持独立查询");
  const effects = calls.map((): ReadEffects => []);
  const results: unknown[] = [];
  const failures: unknown[] = [];
  await runReady(plan, signal, async (step) => {
    const index = calls.findIndex((c) => c.id === step.id);
    const call = calls[index],
      pending = effects[index];
    if (!call || !pending) throw new Error("未找到查询");
    try {
      results[index] = await execute(call, pending);
    } catch (error) {
      failures.push(error);
      throw error;
    }
    return {};
  });
  signal.throwIfAborted();
  if (failures.length) throw failures[0];
  for (const effect of effects.flat()) {
    signal.throwIfAborted();
    await effect();
  }
  return results;
}
