import { PDFDocument } from "@pdfme/pdf-lib";
import { sampleFor, standardTemplates } from "@xpense/shared";
import { expect, it } from "vitest";
import { RenderService } from "./render.service.js";

it("拒绝超限，真实取消后可继续生成多页 PDF", async () => {
  const service = new RenderService();
  const draft = standardTemplates()[0]?.draft;
  if (!draft) throw Error("缺模板");
  const data = sampleFor(draft.sceneCode, "multi");
  const signal = new AbortController().signal;
  const excess = structuredClone(data);
  excess.tables.feeItems = Array(1001).fill({});
  await expect(service.render({ draft, data: excess }, signal)).rejects.toMatchObject({
    code: "PRINT_LIMIT",
  });
  const abort = new AbortController();
  const work = service.render({ draft, data }, abort.signal);
  abort.abort();
  await expect(work).rejects.toMatchObject({ code: "PRINT_ABORTED" });
  expect(service.activeCount).toBe(0);
  const bytes = await service.render({ draft, data }, signal);
  expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
  expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
  await service.onModuleDestroy();
}, 25000);
it("异常退出不会占用后续任务槽位", async () => {
  const { Worker } = await import("node:worker_threads");
  class FailedOnce extends RenderService {
    first = true;
    protected override spawn(input: Parameters<RenderService["render"]>[0]) {
      if (!this.first) return super.spawn(input);
      this.first = false;
      return new Worker("process.exit(1)", { eval: true, env: {}, execArgv: [] });
    }
  }
  const service = new FailedOnce();
  const draft = standardTemplates()[0]?.draft;
  if (!draft) throw Error("缺少模板");
  const run = () =>
    service.render(
      { draft, data: sampleFor(draft.sceneCode, "normal") },
      new AbortController().signal,
    );
  await expect(run()).rejects.toMatchObject({ code: "PRINT_FAILED" });
  expect(service.activeCount).toBe(0);
  expect((await run()).length).toBeGreaterThan(5);
  await service.onModuleDestroy();
}, 20000);
