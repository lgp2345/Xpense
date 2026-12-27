import { parseArgs } from "node:util";

const { positionals } = parseArgs({ allowPositionals: true });
const origin = new URL(positionals[0]);
if (
  !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname) ||
  !["http:", "https:"].includes(origin.protocol)
)
  throw new Error("请提供本机 Vite 服务地址");

async function readModule(path) {
  const response = await fetch(new URL(path, origin), {
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  const text = await response.text();
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("javascript") ||
    !text.trim() ||
    /^\s*</.test(text)
  )
    throw new Error(`开发模块不可用 ${path} (${response.status})`);
  process.stdout.write(`OK ${path}\n`);
  return text;
}

for (const path of [
  "/src/routes/login.tsx",
  "/src/routes/_authenticated/(rental)/rentals/bills/index.tsx",
  "/src/routes/_authenticated/(print)/print/templates/index.tsx",
  "/src/routes/_session/_shell/platform/print/templates/index.tsx",
  "/src/features/print/templates/template-list-page.tsx",
  "/src/features/print/preview/print-preview-dialog.tsx",
  "/src/routes/_authenticated.tsx",
  "/src/routes/_authenticated.tsx?tsr-split=component",
]) {
  const code = await readModule(path);
  if (/(?:@pdfme|\/pdfme\/|NotoSansCJKsc-Regular\.otf)/.test(code))
    throw new Error(`普通路由提前加载了打印依赖 ${path}`);
}
for (const path of [
  "/src/routes/_authenticated/(print)/print/templates/new.tsx",
  "/src/routes/_session/_shell/platform/print/templates/new.tsx",
  "/src/features/print/designer/template-designer-page.tsx",
])
  await readModule(path);
const runtime = await readModule("/src/features/print/designer/browser-runtime.ts");
const imports = [...runtime.matchAll(/import\(\s*["'](\/[^"']+)["']\s*\)/g)].map(
  (match) => match[1],
);
if (
  !imports.some((path) => path.includes("ui")) ||
  !imports.some((path) => path.includes("generator"))
)
  throw new Error("未识别设计器和生成器分包");
for (const path of new Set(imports)) await readModule(path);
