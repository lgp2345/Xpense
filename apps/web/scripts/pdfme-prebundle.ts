import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { build, normalizePath, type Plugin, version } from "vite";

// Vite 8 的开发扫描器无法解析 pdfme UI 入口和 generator / schemas 的超大共享块。
// 分入口压缩，保留懒加载；converter 仍从包目录解析相对 Worker 路径。
export function pdfmePrebundle(): Plugin {
  const require = createRequire(import.meta.url);
  const converterEntry = require.resolve("@pdfme/converter");
  return {
    name: "xpense:pdfme-prebundle",
    apply: "serve",
    async configureServer(server) {
      // 预编译的 Worker 内嵌 PDFium，直接返回该静态文件，避免 14 MB 脚本进入导入分析。
      const assets = join(dirname(converterEntry), "assets");
      const worker = (await readdir(assets)).find((name) =>
        /^clawpdf-worker-[\w-]+\.js$/.test(name),
      );
      if (!worker) return;
      const file = join(assets, worker);
      const url = `/@fs/${normalizePath(file).replace(/^\//, "")}`;
      server.middlewares.use((req, res, next) => {
        if (req.method !== "GET" || req.url?.split("?")[0] !== url) return next();
        res.setHeader("Content-Type", "text/javascript; charset=utf-8");
        createReadStream(file).on("error", next).pipe(res);
      });
    },
    async config() {
      // converter 不经过依赖优化，需同时打包其两个入口依赖，避免浏览器直接加载 CommonJS 的 pako。
      const converter = createRequire(converterEntry);
      const input = {
        ui: require.resolve("@pdfme/ui"),
        generator: require.resolve("@pdfme/generator"),
        schemas: require.resolve("@pdfme/schemas"),
        common: converter.resolve("@pdfme/common"),
        "pdf-lib": converter.resolve("@pdfme/pdf-lib"),
      };
      const root = join(import.meta.dirname, "..");
      const key = createHash("sha256")
        .update(version)
        .update(await readFile(join(root, "../../pnpm-lock.yaml")))
        .update(await readFile(new URL(import.meta.url)))
        .digest("hex")
        .slice(0, 16);
      const outDir = join(root, "node_modules/.cache/pdfme", key);
      const alias = Object.fromEntries(
        Object.keys(input).map((name) => [`@pdfme/${name}`, join(outDir, `${name}.js`)]),
      );
      if (!Object.values(alias).every((file) => existsSync(file))) {
        await build({
          configFile: false,
          publicDir: false,
          logLevel: "error",
          build: {
            outDir,
            emptyOutDir: false,
            rolldownOptions: {
              input,
              external: ["@pdfme/converter"],
              output: { entryFileNames: "[name].js", minify: true },
              preserveEntrySignatures: "strict",
            },
          },
        });
      }
      return { optimizeDeps: { exclude: Object.keys(alias) }, resolve: { alias } };
    },
  };
}
