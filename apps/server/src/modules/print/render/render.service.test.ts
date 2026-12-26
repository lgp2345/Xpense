import { sampleFor, standardTemplates } from "@xpense/shared";
import { afterEach, expect, it, vi } from "vitest";
import { RenderService } from "./render.service.js";

const draft = standardTemplates()[0]?.draft;
if (!draft) throw Error("缺少模板");
const input = { draft, data: sampleFor(draft.sceneCode, "normal") };
afterEach(() => {
  vi.useRealTimers();
});
it("两个并发和八个等待，拒绝超额，撤销和关闭清理全部工作", async () => {
  const service = new RenderService();
  const controllers = Array.from({ length: 10 }, () => new AbortController());
  const work = controllers.map((c) => service.render(input, c.signal).catch((e) => e.code));
  expect(service.activeCount).toBe(2);
  await expect(service.render(input, new AbortController().signal)).rejects.toMatchObject({
    code: "PRINT_BUSY",
  });
  controllers[8]?.abort();
  controllers[0]?.abort();
  await service.onModuleDestroy();
  expect(await Promise.all(work)).toEqual(Array(10).fill("PRINT_ABORTED"));
  expect(service.activeCount).toBe(0);
});
it("超时终止线程并释放槽位", async () => {
  vi.useFakeTimers();
  const service = new RenderService();
  const pending = expect(service.render(input, new AbortController().signal)).rejects.toMatchObject(
    { code: "PRINT_TIMEOUT" },
  );
  vi.advanceTimersByTime(15001);
  await pending;
  expect(service.activeCount).toBe(0);
});
