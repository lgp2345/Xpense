import { ConflictException } from "@nestjs/common";
import { expect, it, vi } from "vitest";
import { runReadGroup, runReady } from "./chat-step-runner.service.js";
import { buildPlan, readySteps, retryStep, reviseStep } from "./chat-task-plan.js";

const chain = [
  { id: "draft", action: "contract.draft" },
  { id: "sign", action: "contract.confirm", after: ["draft"], refs: { id: "draft" } },
  { id: "bill", action: "bill.period", after: ["sign"], refs: { contractId: "sign" } },
];
it("拒绝未知动作、环路及未声明的结果引用", () => {
  for (const steps of [
    [{ id: "a", action: "submit_sql" }],
    [{ ...chain[0], after: ["bill"] }, ...chain.slice(1)],
    [chain[0], { ...chain[1], after: [] }],
    [chain[0], { ...chain[1], refs: { amountMinor: "draft" } }],
  ])
    expect(() => buildPlan({ steps })).toThrow();
});
it("签约失败阻止出账，重试不重复成功步骤", async () => {
  const plan = buildPlan({ steps: chain });
  const signal = new AbortController().signal;
  await runReady(plan, signal, async () => ({ resultId: "contract-id" }));
  await runReady(plan, signal, async (step) => {
    expect(step.values.id).toBe("contract-id");
    throw new ConflictException("private");
  });
  expect(readySteps(plan)).toEqual([]);
  expect(JSON.stringify(plan)).not.toContain("private");
  retryStep(plan, "sign");
  expect(readySteps(plan)).toEqual(["sign"]);
  expect(() => reviseStep(plan, "draft", {})).toThrow();
});
it("独立查询并行且展示顺序稳定，停止不再执行", async () => {
  const p = buildPlan({
    steps: [
      { id: "1", action: "list_properties" },
      { id: "2", action: "personal_monthly" },
    ],
  });
  const started: string[] = [];
  await runReady(p, new AbortController().signal, async (step) => {
    started.push(step.id);
    await Promise.resolve();
    expect(started.length).toBe(2);
    return { resultId: step.id };
  });
  expect(p.steps.map((s) => s.resultId)).toEqual(["1", "2"]);
  const fn = vi.fn();
  await expect(runReady(buildPlan({ steps: chain }), AbortSignal.abort(), fn)).rejects.toThrow();
  expect(fn).not.toHaveBeenCalled();
});
it("后返回的第一项仍排在前面，权限与快照按调用顺序合并", async () => {
  const calls = [
    { name: "list_properties", id: "first" },
    { name: "list_bills", id: "second" },
  ];
  const effects: string[] = [];
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const result = await runReadGroup(calls, new AbortController().signal, async (item, pending) => {
    if (item.id === "first") await gate;
    else release();
    pending.push(async () => {
      effects.push(item.id);
    });
    return item.id;
  });
  expect(result).toEqual(["first", "second"]);
  expect(effects).toEqual(result);
});
it("结果未知的写操作不能重试或修改，失败不泄露内部信息", async () => {
  const plan = buildPlan({ steps: chain });
  await runReady(plan, new AbortController().signal, async () => {
    throw Error("private");
  });
  expect(plan.steps[0]?.error?.action).toBe("verify");
  expect(() => retryStep(plan, "draft")).toThrow();
  expect(() => reviseStep(plan, "draft", {})).toThrow();
});
it("修订仅作用于未执行后继，已完成的独立步骤保持不变", async () => {
  const plan = buildPlan({ steps: [...chain, { id: "read", action: "list_bills" }] });
  await runReady(plan, new AbortController().signal, async () => ({ resultId: "saved" }));
  reviseStep(plan, "draft", { rentAmountMinor: 3000 });
  expect(readySteps(plan)).toEqual(["draft"]);
  expect(plan.steps.at(-1)).toMatchObject({ state: "done", resultId: "saved" });
});
