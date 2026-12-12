import { describe, expect, it } from "vitest";
import { requestContext as context } from "./request-context.js";

describe("请求追踪", () => {
  it("重试与并发子调用相互隔离，异常后恢复父节点", async () => {
    const run = () =>
      context.run("retry", async () => {
        const root = context.currentSpan();
        const children = await Promise.all(
          (["http", "sql"] as const).map((kind) =>
            context.withChildSpan(kind, async () => {
              await Promise.resolve();
              return context.currentSpan();
            }),
          ),
        );
        expect(children[0]?.spanId).not.toBe(children[1]?.spanId);
        for (const child of children)
          expect(child).toMatchObject({
            requestId: "retry",
            traceId: root?.traceId,
            parentSpanId: root?.spanId,
          });
        expect(() =>
          context.withChildSpan("sql", () => {
            throw Error("failed");
          }),
        ).toThrow();
        expect(context.currentSpan()).toBe(root);
        return root;
      });
    const [a, b] = await Promise.all([run(), run()]);
    expect(a?.traceId).not.toBe(b?.traceId);
    expect(context.currentSpan()).toBeNull();
  });
  it("后台任务可建立无请求编号的根节点，流消费期间保持子节点", async () => {
    await context.withChildSpan("task", async () => {
      const root = context.currentSpan();
      expect(root).toMatchObject({ requestId: null, parentSpanId: null });
      async function* stream() {
        await Promise.resolve();
        yield context.currentSpan();
      }
      await context.withChildSpan("ai", async () => {
        for await (const span of stream())
          expect(span).toMatchObject({ kind: "ai", parentSpanId: root?.spanId });
      });
    });
  });
});

it("认证后子调用继承用户和组织，并发请求互不影响", async () => {
  await Promise.all(
    ["a", "b"].map((id) =>
      context.run(id, async () => {
        context.bindIdentity({ userId: id, organizationId: id, accessScope: "organization" });
        await Promise.resolve();
        context.withChildSpan("ai", () =>
          context.withChildSpan("http", () =>
            context.withChildSpan("sql", (span) => {
              expect(span).toMatchObject({ userId: id, organizationId: id, space: "organization" });
            }),
          ),
        );
      }),
    ),
  );
  context.run("other", () =>
    context.withChildSpan("sql", (span) => expect(span).not.toHaveProperty("organizationId")),
  );
});
