import { expect, it } from "vitest";
import { collectUsage, normalizeUsage, observeUsageResponse } from "./model-usage.js";

it("总量、缓存缺失和明确的零分别保留", () => {
  const only = normalizeUsage({ total_tokens: 12000, privateText: "内容" });
  const zero = normalizeUsage({
    prompt_tokens: 10000,
    completion_tokens: 2000,
    prompt_cache_hit_tokens: 0,
  });
  expect([only.total, only.input, only.cacheHit, zero.cacheHit]).toEqual([12000n, null, null, 0n]);
  expect(collectUsage(only, only)).toEqual(only);
  expect(collectUsage(zero, normalizeUsage({}))).toEqual(zero);
  expect(only).not.toHaveProperty("privateText");
  expect(
    normalizeUsage({ input_tokens: 7, output_tokens: 3, input_token_details: { cache_read: 4 } }),
  ).toMatchObject({ cacheHit: 4n, total: 10n });
});
it.each([
  { prompt_tokens: -1 },
  { total_tokens: 1.5 },
  { prompt_tokens: 10, prompt_cache_hit_tokens: 11 },
  { prompt_tokens: 2, completion_tokens: 3, total_tokens: 4 },
])("异常凭据不覆盖已确认快照 %j", (raw) => {
  const before = normalizeUsage({ total_tokens: 5 });
  const conflict = normalizeUsage(raw);
  expect(conflict.reason).toBe("invalid");
  expect(collectUsage(before, conflict).total).toBe(5n);
});
it("流式分片、重复累计帧和无用量结束帧不改变原始内容", async () => {
  const data =
    'data: {"usage":{"total_tokens":12000}}\r\n\r\ndata: {"usage":{"total_tokens":12000}}\n\ndata: [DONE]\n\n';
  const chunks = new ReadableStream({
    start(c) {
      for (const ch of data) c.enqueue(new TextEncoder().encode(ch));
      c.close();
    },
  });
  const values: bigint[] = [];
  const res = observeUsageResponse(
    new Response(chunks, { headers: { "content-type": "text/event-stream" } }),
    async (e) => {
      if (e.total !== null) values.push(e.total);
    },
  );
  expect(await res.text()).toEqual(data);
  expect(values).toEqual([12000n]);
});
