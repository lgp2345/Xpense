import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createServer } from "vite";
import { pdfmePrebundle } from "./pdfme-prebundle.ts";

// 从空缓存扫描真实的动态导入，再对浏览器请求的设计器模块做导入分析。
const cacheDir = await mkdtemp(join(tmpdir(), "xpense-vite-"));
try {
  const server = await createServer({
    configFile: false,
    cacheDir,
    plugins: [pdfmePrebundle()],
    server: { middlewareMode: true, hmr: false, watch: null, preTransformRequests: false },
    optimizeDeps: {
      entries: ["src/features/print/design-canvas.tsx"],
      exclude: ["@pdfme/converter"],
    },
    resolve: { alias: { "@": join(process.cwd(), "src") } },
  });
  try {
    const result = await server.transformRequest("/src/features/print/design-canvas.tsx");
    assert.ok(result?.code.includes("Designer"));
    const id = await server.pluginContainer.resolveId("@pdfme/ui");
    assert.ok(id);
    const dir = dirname(id.id);
    for (const file of await readdir(dir, { recursive: true })) {
      if (file.endsWith(".js")) {
        const chunk = await server.transformRequest(join(dir, file));
        assert.ok(chunk?.code, file);
      }
    }
  } finally {
    await server.close();
  }
} finally {
  await rm(cacheDir, { recursive: true, force: true });
}
