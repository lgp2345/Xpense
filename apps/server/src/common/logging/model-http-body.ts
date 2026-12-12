/** 模型传输仅检查 JSON 正文，不读取认证头、系统提示词和工具定义。 */
export function modelRequest(body: unknown) {
  if (typeof body !== "string") return;
  try {
    const data = JSON.parse(body);
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    delete data.tools;
    if (Array.isArray(data.messages)) {
      data.messages = data.messages.filter(
        (message: { role?: string } | null) =>
          message?.role !== "system" && message?.role !== "developer",
      );
    }
    return data;
  } catch {
    return undefined;
  }
}

// 按 SDK 的读取速度透传，不 clone 整条流。SSE 先拼接回复，避免凭证分散在多个分片中。
export function observeModelResponse(
  source: Response,
  kb: number,
  finish: (body?: unknown, truncated?: boolean) => void,
) {
  const type = source.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const stream = type === "text/event-stream";
  if (
    !source.body ||
    source.bodyUsed ||
    source.body.locked ||
    (!stream && type !== "application/json" && type !== "text/plain")
  ) {
    finish();
    return source;
  }
  const reader = source.body.getReader();
  const decoder = new TextDecoder();
  const limit = kb * 1024;
  let pending = "",
    output = "",
    done = false;
  function settle(body?: unknown, truncated = false) {
    if (done) return;
    done = true;
    finish(body, truncated);
    pending = output = "";
  }
  function capture(bytes?: Uint8Array) {
    if (done) return;
    try {
      pending += decoder.decode(bytes, { stream: bytes !== undefined });
      if (stream) {
        const lines = pending.split("\n");
        pending = bytes ? (lines.pop() ?? "") : "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") return settle(output);
          if (!data) continue;
          const text = JSON.parse(data)?.choices?.[0]?.delta?.content;
          if (typeof text === "string") output += text;
          if (output.length > limit) return settle(output.slice(0, limit + 1), true);
        }
      }
      if (pending.length > limit && (stream || type === "application/json"))
        return settle(undefined, true);
      if (pending.length > limit) return settle(pending.slice(0, limit + 1), true);
      if (!bytes)
        settle(stream ? output : type === "application/json" ? JSON.parse(pending) : pending);
    } catch {
      // 不回退到可能含凭证的原始字节，解析失败不影响 SDK。
      settle();
    }
  }
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const chunk = await reader.read();
        if (chunk.done) {
          capture();
          controller.close();
        } else {
          capture(chunk.value);
          controller.enqueue(chunk.value);
        }
      } catch (error) {
        settle();
        controller.error(error);
      }
    },
    cancel(reason) {
      settle();
      return reader.cancel(reason);
    },
  });
  return new Response(body, {
    status: source.status,
    statusText: source.statusText,
    headers: source.headers,
  });
}
