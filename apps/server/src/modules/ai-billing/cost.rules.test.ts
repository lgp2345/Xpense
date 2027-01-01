import { expect, it } from "vitest";
import { normalizeUsage } from "../ai-chat/model-usage.js";
import { assessUsage, diffAssessment } from "./cost.rules.js";

it("零命中有别于无缓存明细，补数不重复入账", () => {
  const price = { rateHit: "0.50", rateMiss: "2", rateOutput: "8" };
  const get = (n?: number) =>
    assessUsage(
      normalizeUsage({ prompt_tokens: 10000, completion_tokens: 2000, prompt_cache_hit_tokens: n }),
      price,
    );
  const old = assessUsage(normalizeUsage({ total_tokens: 12000 }), price);
  expect(get(4000).cost8).toBe(3000000n);
  expect(get().cost8).toBe(3600000n);
  expect([get().state, get(0).state, old.cost8]).toEqual(["estimated", "calculated", null]);
  expect(diffAssessment(old, get(0)).tokens).toBe(0n);
  expect(assessUsage(normalizeUsage({ total_tokens: "9007199254740993" }), null).confirmed).toBe(
    9007199254740993n,
  );
});
