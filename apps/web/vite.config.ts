import { createRequire } from "node:module";
import { fileURLToPath, URL } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { codeInspectorPlugin } from "code-inspector-plugin";
import { defineConfig } from "vitest/config";

const apiPrefix = process.env.VITE_API_PREFIX ?? "api";
const apiBasePath = `/${apiPrefix}`;
const apiProxyTarget = process.env.API_PROXY_TARGET ?? "http://localhost:4000";
const isVitest = process.env.VITEST === "true";
const pdfmeRequire = createRequire(import.meta.resolve("@pdfme/common"));

export default defineConfig({
  plugins: [
    tanstackRouter({
      autoCodeSplitting: true,
      generatedRouteTree: "./src/routeTree.gen.ts",
      routeFileIgnorePattern: "\\.test\\.[cm]?[jt]sx?$",
      routeFileIgnorePrefix: "-",
      routesDirectory: "./src/routes",
    }),
    react(),
    tailwindcss(),
    ...(isVitest ? [] : [codeInspectorPlugin({ bundler: "vite" })]),
  ],
  optimizeDeps: {
    // Vite 8.1 直接扫描 7.4 MB 的 UI 入口会耗尽 WASM 内存，先用 Rolldown 压缩再提取导出。
    extensions: ["/@pdfme/ui/dist/index.js"],
    rolldownOptions: { output: { minify: true } },
    // 保持 converter 的 Worker 相对路径指向原包。
    exclude: ["@pdfme/converter"],
    // 一次发现全部入口及其 buffer 依赖，避免首次打开设计器时二次优化导致页面重载。
    include: ["@pdfme/common", "@pdfme/generator", "@pdfme/pdf-lib", "@pdfme/schemas", "@pdfme/ui"],
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      buffer: pdfmeRequire.resolve("buffer/"),
    },
  },
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    strictPort: Boolean(process.env.WEB_PORT),
    allowedHosts: [".trycloudflare.com"],
    proxy: {
      [apiBasePath]: {
        target: apiProxyTarget,
        changeOrigin: true,
        secure: false,
      },
    },
  },
  test: {
    environment: "jsdom",
    fileParallelism: false,
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
  },
});
