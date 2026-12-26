import { parentPort, workerData } from "node:worker_threads";
import { type RenderInput, renderDocument } from "@xpense/shared";
import { loadNodeRuntime } from "./node-runtime.js";

const port = parentPort;
if (!port) throw new Error("缺少渲染线程通信端口");
try {
  const { draft, data } = workerData as RenderInput;
  const runtime = await loadNodeRuntime();
  const bytes = await renderDocument(runtime, draft, data);
  port.postMessage({ bytes });
} catch (error) {
  const limit = error instanceof Error && "code" in error && error.code === "PRINT_LIMIT";
  const overflow = error instanceof Error && error.message.startsWith("内容超出模板范围");
  port.postMessage({ code: limit ? "PRINT_LIMIT" : overflow ? "PRINT_OVERFLOW" : "PRINT_FAILED" });
}
