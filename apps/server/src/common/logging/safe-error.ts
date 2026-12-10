import { types } from "node:util";

export type SafeError = {
  type: string;
  message: string;
  code?: string;
  stack?: string;
  cause?: SafeError;
};
const nativeStack = Object.getOwnPropertyDescriptor(new Error(), "stack")?.get;
const codes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "23505",
  "23503",
  "40001",
  "40P01",
  "57014",
]);
function field(error: Error, key: string): unknown {
  return Object.getOwnPropertyDescriptor(error, key)?.value;
}

function frames(error: Error): string | undefined {
  const descriptor = Object.getOwnPropertyDescriptor(error, "stack");
  let stack = descriptor?.value;
  // V8 延迟格式化堆栈时会读取 name 和 message，跳过自定义访问器。
  if (
    nativeStack &&
    descriptor?.get === nativeStack &&
    Object.getPrototypeOf(error) === Error.prototype &&
    !Object.hasOwn(error, "toString") &&
    ["name", "message"].every((key) => {
      const d = Object.getOwnPropertyDescriptor(error, key);
      return !d || typeof d.value === "string";
    })
  )
    stack = nativeStack.call(error);
  if (typeof stack !== "string") return;
  return (
    stack
      .split("\n")
      .slice(1, 65)
      .flatMap((line) => {
        const match = /^\s+at .*\/([\w.-]+\.[cm]?[jt]s:\d+:\d+)\)?$/.exec(line);
        return match ? [match[1]] : [];
      })
      .join("\n") || undefined
  );
}

/** 异常消息可能包含 SQL、凭证或聊天内容，只保留可定位的源码位置和已知错误码。 */
export function safeError(error: unknown, seen = new WeakSet<Error>(), depth = 0): SafeError {
  if (!types.isNativeError(error)) return { type: "UnknownError", message: "[Redacted]" };
  const type =
    [TypeError, RangeError, SyntaxError, ReferenceError, URIError].find(
      (ctor) => error instanceof ctor,
    )?.name ?? "Error";
  if (seen.has(error)) return { type, message: "[Circular]" };
  if (depth >= 8) return { type, message: "[Truncated]" };
  seen.add(error);
  const code = field(error, "code");
  const cause = field(error, "cause");
  const stack = frames(error);
  return {
    type,
    message: "[Redacted]",
    ...(typeof code === "string" && codes.has(code) ? { code } : {}),
    ...(stack ? { stack } : {}),
    ...(cause === undefined ? {} : { cause: safeError(cause, seen, depth + 1) }),
  };
}
