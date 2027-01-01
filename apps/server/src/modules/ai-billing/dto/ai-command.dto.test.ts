import { describe, expect, it } from "vitest";
import { aiCommandSchema, aiVersionedCommandSchema } from "./ai-command.dto.js";

describe("AI 管理写入参数", () => {
  it("请求号不能为空或超长，并拒绝无关字段", () => {
    for (const requestId of [null, undefined, 0, "", "   ", "a".repeat(129)]) {
      expect(aiCommandSchema.safeParse({ requestId }).success).toBe(false);
    }
    expect(aiCommandSchema.safeParse({ requestId: "request", isSuperAdmin: true }).success).toBe(
      false,
    );
    expect(aiCommandSchema.parse({ requestId: " request " })).toEqual({ requestId: "request" });
  });
  it("修改对象时需要明确的非负安全整数版本", () => {
    const command = { requestId: "request" };
    for (const expectedVersion of [null, undefined, -1, 1.1, "2", Number.MAX_SAFE_INTEGER + 1]) {
      expect(aiVersionedCommandSchema.safeParse({ ...command, expectedVersion }).success).toBe(
        false,
      );
    }
    expect(aiVersionedCommandSchema.parse({ ...command, expectedVersion: 0 })).toEqual({
      ...command,
      expectedVersion: 0,
    });
    expect(
      aiVersionedCommandSchema.safeParse({ ...command, expectedVersion: 1, userId: "other" })
        .success,
    ).toBe(false);
  });
});
