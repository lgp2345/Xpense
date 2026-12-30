export type UsageEvidence = {
  input: bigint | null;
  output: bigint | null;
  total: bigint | null;
  cacheHit: bigint | null;
  reason: "invalid" | "missing" | "total-only" | null;
};
export interface ModelMeter {
  begin?(round: number, model: string, provider: string): Promise<void>;
  usage(round: number, evidence: UsageEvidence): Promise<void>;
  end?(round: number, status: "completed" | "failed" | "interrupted"): Promise<void>;
}
const record = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
const blank: UsageEvidence = {
  input: null,
  output: null,
  total: null,
  cacheHit: null,
  reason: "missing",
};

/** 只接收实际用量字段，未知和已确认的零必须区分。 */
export function normalizeUsage(raw: unknown): UsageEvidence {
  const u = record(raw);
  let invalid = false;
  function count(v: unknown) {
    if (v == null) return null;
    if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return BigInt(v);
    if (typeof v === "bigint" && v >= 0n) return v;
    if (typeof v === "string" && /^\d{1,30}$/.test(v)) return BigInt(v);
    invalid = true;
    return null;
  }
  const input = count(u.prompt_tokens ?? u.input_tokens),
    output = count(u.completion_tokens ?? u.output_tokens);
  const cacheHit = count(
    u.prompt_cache_hit_tokens ??
      record(u.prompt_tokens_details).cached_tokens ??
      record(u.input_token_details).cache_read,
  );
  const miss = count(u.prompt_cache_miss_tokens);
  const total =
    count(u.total_tokens) ?? (input !== null && output !== null ? input + output : null);
  if (
    invalid ||
    (cacheHit !== null &&
      input !== null &&
      (cacheHit > input || (miss !== null && miss + cacheHit !== input))) ||
    (total !== null &&
      ((input ?? 0n) + (output ?? 0n) > total ||
        (input !== null && output !== null && input + output !== total)))
  )
    return { ...blank, reason: "invalid" };
  return {
    input,
    output,
    total,
    cacheHit,
    reason: total === null ? "missing" : input === null || output === null ? "total-only" : null,
  };
}

export function collectUsage(previous: UsageEvidence, next: UsageEvidence): UsageEvidence {
  if (next.reason === "invalid" || previous.reason === "invalid")
    return { ...previous, reason: "invalid" };
  if (next.total === null && previous.total !== null) return previous;
  if (next.total !== null && previous.total !== null && next.total < previous.total)
    return { ...previous, reason: "invalid" };
  if (next.total !== previous.total) return next;
  if (next.input === null && previous.input !== null) return previous;
  return { ...next, cacheHit: next.cacheHit ?? previous.cacheHit };
}

/** 在 SDK 合并片段之前读取 SSE 用量快照，原字节仍交给原消费者。 */
export function observeUsageResponse(
  response: Response,
  onUsage: (e: UsageEvidence) => Promise<void>,
) {
  if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream"))
    return response;
  const decoder = new TextDecoder();
  let pending = "",
    oversized = false,
    prev = blank;
  async function read(line: string) {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let value: unknown;
    try {
      value = JSON.parse(data);
    } catch {
      return;
    }
    const usage = record(value).usage;
    if (!usage) return;
    const next = collectUsage(prev, normalizeUsage(usage));
    if (
      next.total === prev.total &&
      next.input === prev.input &&
      next.output === prev.output &&
      next.cacheHit === prev.cacheHit &&
      next.reason === prev.reason
    )
      return;
    prev = next;
    await onUsage(next);
  }
  const body = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      async transform(chunk, controller) {
        const lines = (pending + decoder.decode(chunk, { stream: true })).split("\n");
        pending = lines.pop() ?? "";
        for (const line of lines) {
          if (!oversized) await read(line);
          oversized = false;
        }
        if (pending.length > 1048576) {
          pending = "";
          oversized = true;
        }
        controller.enqueue(chunk);
      },
      async flush() {
        if (!oversized) await read(pending + decoder.decode());
      },
    }),
  );
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}
