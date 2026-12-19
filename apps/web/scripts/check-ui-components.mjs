import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

// 对应 DESIGN.md 第 6 节。组合控件只提示最外层，内部的独立控件仍逐项检查。
const replacements = new Map([
  ["button", "Button"],
  ["textarea", "Textarea"],
  ["select", "Select 或 MultipleSelector"],
  ["option", "SelectItem"],
  ["dialog", "Dialog 或 AlertDialog"],
  ["details", "Collapsible"],
  ["summary", "CollapsibleTrigger"],
  ["progress", "Progress（按需引入）"],
  ["table", "Table"],
  ["caption", "TableCaption"],
  ["thead", "TableHeader"],
  ["tbody", "TableBody"],
  ["tfoot", "TableFooter"],
  ["tr", "TableRow"],
  ["th", "TableHead"],
  ["td", "TableCell"],
]);

const groups = new Map([
  ["option", "select"],
  ["summary", "details"],
  ...["caption", "thead", "tbody", "tfoot", "tr", "th", "td"].map((tag) => [tag, "table"]),
]);

const specialInputs = new Map([
  ["date", "DatePickerInput"],
  ["checkbox", "Checkbox"],
  ["radio", "RadioGroup"],
]);

function literal(attribute) {
  const value = attribute.initializer;
  if (!value) return true;
  const expr = ts.isJsxExpression(value) ? value.expression : value;
  if (!expr) return undefined;
  if (ts.isStringLiteralLike(expr)) return expr.text;
  if (expr.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (ts.isPrefixUnaryExpression(expr) && expr.getText() === "-1") return "-1";
}

function isHiddenSubmit(attrs) {
  if (attrs.type !== "submit") return false;
  if (attrs.hidden === true || attrs.hidden === "") return true;
  // 只豁免静态隐藏写法，避免放过 hidden md:inline-flex 等可见按钮。
  const classes = typeof attrs.className === "string" ? attrs.className.trim() : "";
  return (
    classes === "hidden" ||
    (classes === "sr-only" &&
      attrs.tabIndex === "-1" &&
      (attrs["aria-hidden"] === true || attrs["aria-hidden"] === "true"))
  );
}

function isGrouped(node, tag) {
  const group = groups.get(tag);
  if (!group) return false;
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isJsxElement(parent) && parent.openingElement.tagName.getText() === group) return true;
  }
  return false;
}

function checkElement(node, inputs, report) {
  const tag = node.tagName.getText();
  if (tag === "label") return report(node, "请使用 Label 或 FieldLabel。", "WARNING");
  if (tag === "hr") return report(node, "视觉分隔线请使用 Separator。", "WARNING");

  if (tag === "input" || inputs.has(tag) || tag === "button") {
    let attrs = {};
    for (const prop of node.attributes.properties) {
      if (ts.isJsxAttribute(prop)) {
        attrs[prop.name.getText()] = literal(prop);
      } else if (tag === "button" || tag === "input") {
        // 展开属性可能覆盖之前的隐藏声明，只有其后的显式属性可作为豁免依据。
        attrs = {};
      }
    }
    if (tag === "button") {
      if (isHiddenSubmit(attrs)) return;
    } else {
      const type = typeof attrs.type === "string" ? attrs.type.toLowerCase() : "";
      if (type === "hidden") return;
      if (type === "month") return report(node, "请核对月份选择控件的复用方案。", "WARNING");
      const replacement = specialInputs.get(type);
      if (replacement) return report(node, `请将 <${tag} type="${type}"> 替换为 ${replacement}。`);
      if (tag === "input") report(node, "请使用 Input 或对应的专用输入组件。");
      return;
    }
  }

  const replacement = replacements.get(tag);
  if (replacement && !isGrouped(node, tag)) report(node, `请将 <${tag}> 替换为 ${replacement}。`);
}

export function inspectSource(path, source) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const issues = [];
  function add(position, level, message) {
    const { line, character } = file.getLineAndCharacterOfPosition(position);
    issues.push({ line: line + 1, column: character + 1, level, message });
  }
  function report(node, message, level = "ERROR") {
    add(node.getStart(file), level, message);
  }

  const diagnostic = file.parseDiagnostics[0];
  if (diagnostic) {
    add(diagnostic.start, "ERROR", `语法解析失败，请先修复语法错误（TS${diagnostic.code}）。`);
    return issues;
  }

  const inputs = new Set(["Input"]);
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || statement.importClause?.isTypeOnly) continue;
    const module = statement.moduleSpecifier.text;
    const bindings = statement.importClause?.namedBindings;
    if (/(^|\/)ui\/input$/.test(module) && bindings) {
      if (ts.isNamespaceImport(bindings)) {
        inputs.add(`${bindings.name.text}.Input`);
      } else {
        for (const spec of bindings.elements) {
          if ((spec.propertyName ?? spec.name).text === "Input") inputs.add(spec.name.text);
        }
      }
    }
    if (module === "@base-ui/react" || module.startsWith("@base-ui/react/")) {
      if (
        !statement.importClause?.name &&
        bindings &&
        ts.isNamedImports(bindings) &&
        bindings.elements.every((spec) => spec.isTypeOnly)
      ) {
        continue;
      }
      report(
        statement,
        "业务层直接引用了 Base UI，请复用项目组件或核对特殊组合的依据。",
        "WARNING",
      );
    }
  }

  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      checkElement(node, inputs, report);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return issues;
}

const roots = new Set(["components", "features", "pages", "routes"]);
const excludedDirs = new Set([
  "__tests__",
  "__mocks__",
  "mocks",
  "test",
  "tests",
  "generated",
  "__generated__",
]);

function* sourceFiles(root, path = "src") {
  for (const entry of readdirSync(join(root, path), { withFileTypes: true })) {
    if (path === "src" && !roots.has(entry.name)) continue;
    const next = `${path}/${entry.name}`;
    if (entry.isDirectory()) {
      if (next === "src/components/ui" || excludedDirs.has(entry.name)) continue;
      yield* sourceFiles(root, next);
    } else if (
      entry.isFile() &&
      /\.[jt]sx?$/.test(entry.name) &&
      !/\.(test|spec|mock|gen|generated|d)\.[jt]sx?$/.test(entry.name)
    ) {
      yield next;
    }
  }
}

export function checkProject(root) {
  const lines = [];
  let errors = 0;
  const files = [...sourceFiles(root)].sort();
  for (const path of files) {
    const source = readFileSync(join(root, path), "utf8");
    for (const issue of inspectSource(path, source)) {
      if (issue.level === "ERROR") errors++;
      lines.push(`[${issue.level}] ${path}:${issue.line}:${issue.column} ${issue.message}`);
    }
  }
  const warnings = lines.length - errors;
  lines.push(`已检查 ${files.length} 个文件，${errors} 个错误，${warnings} 个警告。`);
  return { exitCode: errors ? 1 : 0, output: lines.join("\n") };
}

if (import.meta.main) {
  try {
    const result = checkProject(join(import.meta.dirname, ".."));
    process.stdout.write(`${result.output}\n`);
    process.exitCode = result.exitCode;
  } catch (error) {
    process.stderr.write(`UI 组件检查未完成：${error.message}\n`);
    process.exitCode = 1;
  }
}
