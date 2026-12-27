import { renderCases } from "@xpense/shared";
import { expect, it } from "vitest";
import { RenderService } from "./render.service.js";

it("并发阶梯下最多两个运行、八个排队，繁忙后可继续生成", async () => {
  const service = new RenderService();
  const sample = renderCases()[0];
  if (!sample) throw Error("缺少样单");
  const { draft, data } = sample;
  const run = () => service.render({ draft, data }, new AbortController().signal);
  try {
    for (const concurrency of [1, 2, 3, 11]) {
      const start = performance.now();
      let peak = process.memoryUsage.rss();
      const timer = setInterval(() => {
        peak = Math.max(peak, process.memoryUsage.rss());
      }, 20);
      const work = Array.from({ length: concurrency }, run);
      const active = service.activeCount;
      const results = await Promise.allSettled(work);
      clearInterval(timer);
      const failures = results.filter((r) => r.status === "rejected");
      process.stdout.write(
        `${JSON.stringify({
          concurrency,
          ms: Math.round(performance.now() - start),
          peakMiB: Math.round(peak / 1048576),
          rejected: failures.length,
        })}\n`,
      );
      expect(active).toBe(Math.min(concurrency, 2));
      expect(failures).toHaveLength(Math.max(concurrency - 10, 0));
      for (const failure of failures) expect(failure.reason).toMatchObject({ code: "PRINT_BUSY" });
      expect(service.activeCount).toBe(0);
    }
    expect((await run()).length).toBeGreaterThan(5);
  } finally {
    await service.onModuleDestroy();
  }
}, 90000);
