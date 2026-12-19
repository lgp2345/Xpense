import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { checkProject, inspectSource } from "./check-ui-components.mjs";

const inspect = (source) => inspectSource("src/features/demo.tsx", source);

it.each([
  ["<button />", "Button"],
  ["<input />", "Input"],
  ['<input type="checkbox" />', "Checkbox"],
  ["<input type={'radio'} />", "RadioGroup"],
  ['<input type="date" />', "DatePickerInput"],
  ['<Input type="date" />', "DatePickerInput"],
  ['<Input type="checkbox" />', "Checkbox"],
  ["<select />", "Select"],
  ["<option />", "SelectItem"],
  ["<textarea />", "Textarea"],
  ["<table />", "Table"],
  ["<td />", "TableCell"],
  ["<dialog />", "Dialog"],
  ["<details />", "Collapsible"],
  ["<summary />", "CollapsibleTrigger"],
  ["<progress />", "Progress"],
])("拦截 %s 并提供替代组件 %s", (jsx, replacement) => {
  expect(inspect(jsx)).toEqual([
    expect.objectContaining({ level: "ERROR", message: expect.stringContaining(replacement) }),
  ]);
});

it("精确定位跨行标签，并识别 Input 别名和字符串表达式", () => {
  const issues = inspect(`import { Input as Field } from "@/components/ui/input";
const field = (
  <Field
    type={"date"}
  />
);`);
  expect(issues).toMatchObject([
    { line: 3, column: 3, message: expect.stringContaining("DatePickerInput") },
  ]);
});

it("组合控件只报外层一次，仍检查其中的独立控件", () => {
  const issues = inspect(`<>
    <table><tbody><tr><td><button /></td></tr></tbody></table>
    <details><summary>展开</summary><select><option /></select></details>
  </>`);
  expect(issues.map((issue) => issue.line)).toEqual([2, 2, 3, 3]);
});

it("只警告业务使用的 Base UI 原语、原生标签和月份输入", () => {
  const issues = inspect(`import type { Props } from "@base-ui/react/button";
import { Button } from "@base-ui/react/button";
const form = <label><Input type="month"/><input type="month"/></label>;`);
  expect(issues.map(({ level, line }) => [level, line])).toEqual([
    ["WARNING", 2],
    ["WARNING", 3],
    ["WARNING", 3],
    ["WARNING", 3],
  ]);
});

it("不误报公共组件、语义分组、注释和字符串", () => {
  expect(
    inspect(`// <input>
    const text = "<button />";
    const view = <form><fieldset>{/* <label /> */}
      <Button/><Checkbox/><Input type="number"/><Select/><DatePickerInput/>
      <Table><TableBody /></Table><Collapsible/><InputGroup.Input />
    </fieldset></form>;`),
  ).toEqual([]);
});

it("仅豁免隐藏字段和不提供交互入口的隐藏提交按钮", () => {
  const issues = inspect(`<>
    <input type="hidden" />
    <button type="submit" hidden />
    <button className="sr-only" type="submit" tabIndex={-1} aria-hidden="true">提交</button>
    <button className="sr-only" type="submit" />
    <button hidden={false} type="submit" />
    <button hidden type="button" />
  </>`);
  expect(issues.map((issue) => issue.line)).toEqual([5, 6, 7]);
});

it("响应式可见或隐藏状态可能被覆盖时不予豁免", () => {
  const issues = inspect(`<>
    <button type="submit" className="hidden" />
    <button type="submit" className="hidden md:inline-flex" />
    <button type="submit" className="sr-only lg:not-sr-only" tabIndex={-1} aria-hidden />
    <button type="submit" hidden {...props} />
    <input type="hidden" {...props} />
    <input {...props} type="hidden" />
  </>`);
  expect(issues.map((issue) => issue.line)).toEqual([3, 4, 5, 6]);
});

it("识别命名空间输入组件、忽略类型导入并提醒核实分隔线", () => {
  const issues = inspect(`import * as Fields from "@/components/ui/input";
import { type Props } from "@base-ui/react/input";
const view = <><Fields.Input type="date" /><hr /></>;`);
  expect(issues).toMatchObject([
    { level: "ERROR", message: expect.stringContaining("DatePickerInput") },
    { level: "WARNING", message: expect.stringContaining("Separator") },
  ]);
});

it("解析失败时报告文件位置，避免漏检后通过", () => {
  expect(inspect("const view = <Button")).toMatchObject([{ level: "ERROR", line: 1 }]);
});

function project(onTestFinished, files) {
  const root = mkdtempSync(join(tmpdir(), "xpense-ui-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, source] of Object.entries(files)) {
    const file = join(root, "src", path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
  }
  return checkProject(root);
}

it("扫描四个业务目录，排除基础组件、测试、Mock 和生成文件", ({ onTestFinished }) => {
  const result = project(onTestFinished, {
    "features/a/view.tsx": "<select/>",
    "pages/demo.jsx": "<button/>",
    "routes/a.tsx": "<textarea/>",
    "components/field.tsx": "<input/>",
    "components/ui/input.tsx": "<input/>",
    "features/view.test.tsx": "<select/>",
    "routes/view.spec.jsx": "<button/>",
    "components/__mocks__/button.tsx": "<button/>",
    "routes/tree.gen.tsx": "<button/>",
    "pages/a.generated.tsx": "<button/>",
    "test/setup.tsx": "<button/>",
  });
  expect(result.exitCode).toBe(1);
  expect(result.output).toContain("[ERROR] src/features/a/view.tsx:1:1");
  expect(result.output).toContain("4 个错误，0 个警告");
});

it("仅有警告时通过，非 JSX 文件也检查原语导入", ({ onTestFinished }) => {
  const result = project(onTestFinished, {
    "features/controls.ts": 'import { Button } from "@base-ui/react";',
    "components/form.tsx": "<Label/>",
  });
  expect(result.exitCode).toBe(0);
  expect(result.output).toContain("[WARNING] src/features/controls.ts:1:1");
  expect(result.output).toContain("0 个错误，1 个警告");
});

it("全合规时通过", ({ onTestFinished }) => {
  const result = project(onTestFinished, { "pages/list.tsx": "<Table/>" });
  expect(result.exitCode).toBe(0);
  expect(result.output).toContain("0 个错误，0 个警告");
});
