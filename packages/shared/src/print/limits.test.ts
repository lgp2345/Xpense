import { expect, it } from "vitest";
import { assertPrintLimits } from "./limits.js";
import { sampleFor } from "./samples.js";
import { standardTemplates } from "./standard-templates.js";

it("限制实际映射行、UTF8 字节、画布页数和图片像素", () => {
  const draft = standardTemplates()[0]?.draft;
  if (!draft) throw Error("缺少模板");
  const data = sampleFor(draft.sceneCode, "normal");
  const run = () => assertPrintLimits({ draft, data });
  data.tables.feeItems = Array(1000).fill({});
  expect(run).not.toThrow();
  data.tables.feeItems.push({});
  expect(run).toThrow(/1000/);
  data.tables.feeItems = [];
  const page = draft.template.schemas[0];
  if (!page) throw Error("缺少画布");
  draft.template.schemas = Array(31).fill(page);
  expect(run).toThrow(/30/);
  draft.template.schemas = [page];
  const first = page[0];
  if (!first) throw Error("缺少标题");
  first.content = "中".repeat(350000);
  expect(run).toThrow(/1 MiB/);
  first.type = "image";
  const bytes = Uint8Array.from(
    atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    ),
    (c) => c.charCodeAt(0),
  );
  new DataView(bytes.buffer).setUint32(16, 4000001);
  first.content = `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
  expect(run).toThrow(/图片/);
});
