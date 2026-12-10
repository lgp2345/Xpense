import { describe, expect, it, vi } from "vitest";
import { safeError } from "./safe-error.js";

describe("safeError", () => {
  it("保留异常类型、受控错误码与源码位置，丢弃消息和完整路径", () => {
    const cause = Object.assign(new Error("sentinel"), { code: "ECONNREFUSED" });
    const error = new Error("sentinel", { cause });
    error.stack = "Error: sentinel\n    at scan (/private/sentinel/service.ts:12:4)";
    const result = safeError(error);
    expect(result).toMatchObject({
      type: "Error",
      stack: "service.ts:12:4",
      cause: { type: "Error", code: "ECONNREFUSED" },
    });
    expect(JSON.stringify(result)).not.toContain("sentinel");
  });
  it("保留多层原因并终止循环", () => {
    const root = new Error();
    const error = new Error("", {
      cause: new Error("", { cause: new Error("", { cause: root }) }),
    });
    root.cause = error;
    expect(safeError(error).cause?.cause?.cause?.cause?.message).toBe("[Circular]");
  });
  it("不执行自定义访问器或序列化", () => {
    const read = vi.fn(() => "sentinel");
    const error = Object.defineProperty(new Error(), "stack", { get: read });
    expect(JSON.stringify([safeError(error), safeError({ toJSON: read })])).not.toContain(
      "sentinel",
    );
    expect(read).not.toHaveBeenCalled();
  });
});
