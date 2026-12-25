import { basicLayout } from "@xpense/shared";
import { expect, it } from "vitest";
import { applyDesign, designerTemplate } from "./designer-layout";

it("拖动改宽后仍绑定原字段，不把画布示例写进快照", () => {
  const draft = designerTemplate(basicLayout);
  const first = draft.schemas[0]?.[0];
  if (!first) throw new Error();
  first.width /= 2;
  first.position.x += 22.9;
  first.content = "不保存";
  const layout = applyDesign(basicLayout, draft);
  expect(layout.fields[0]).toEqual({ ...basicLayout.fields[0], width: 50, x: 10 });
  expect(layout.fields.slice(1)).toEqual(basicLayout.fields.slice(1));
});
it("拒绝丢失的绑定", () => {
  const draft = designerTemplate(basicLayout);
  draft.schemas[0]?.pop();
  expect(() => applyDesign(basicLayout, draft)).toThrow();
});
