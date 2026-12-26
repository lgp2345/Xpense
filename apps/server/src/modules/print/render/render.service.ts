import { Worker } from "node:worker_threads";
import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { assertPrintLimits, type RenderInput } from "@xpense/shared";

type Job = {
  input: RenderInput;
  signal: AbortSignal;
  resolve: (pdf: Uint8Array) => void;
  reject: (err: Error) => void;
  abort: () => void;
};
const messages = {
  PRINT_BUSY: "打印队列已满，请稍后重试",
  PRINT_ABORTED: "打印已取消",
  PRINT_TIMEOUT: "生成超时，请稍后重试",
  PRINT_LIMIT: "模板或数据超过打印限制",
  PRINT_OVERFLOW: "内容超出模板范围，请调整版式、开启自动分页或切换模板",
  PRINT_FAILED: "生成失败，请检查版式后重试",
};
type Code = keyof typeof messages;
function failure(code: Code) {
  return Object.assign(new Error(messages[code]), { code });
}

@Injectable()
export class RenderService implements OnModuleDestroy {
  private readonly waiting: Job[] = [];
  private readonly running = new Map<Job, Promise<void>>();
  private closed = false;
  get activeCount() {
    return this.running.size;
  }
  async render(input: RenderInput, signal: AbortSignal): Promise<Uint8Array> {
    if (signal.aborted || this.closed) throw failure("PRINT_ABORTED");
    if (this.waiting.length >= 8) throw failure("PRINT_BUSY");
    assertPrintLimits(input);
    return new Promise((resolve, reject) => {
      const job: Job = {
        input,
        signal,
        resolve,
        reject,
        abort: () => {
          const index = this.waiting.indexOf(job);
          if (index >= 0) this.waiting.splice(index, 1);
          reject(failure("PRINT_ABORTED"));
        },
      };
      signal.addEventListener("abort", job.abort, { once: true });
      this.waiting.push(job);
      this.drain();
    });
  }
  private drain() {
    while (!this.closed && this.running.size < 2 && this.waiting.length) {
      const job = this.waiting.shift();
      if (!job) break;
      job.signal.removeEventListener("abort", job.abort);
      let worker: Worker;
      try {
        worker = this.spawn(job.input);
      } catch {
        job.reject(failure("PRINT_FAILED"));
        continue;
      }
      this.running.set(job, this.watch(job, worker));
    }
  }
  protected spawn(input: RenderInput) {
    const dev = import.meta.url.endsWith(".ts");
    const entry = new URL(dev ? "./render-worker.ts" : "./render-worker.js", import.meta.url);
    const source = dev
      ? new URL(
          "data:text/javascript," +
            encodeURIComponent(
              `import {tsImport} from '${import.meta.resolve("tsx/esm/api")}';await tsImport('${entry.href}','${import.meta.url}')`,
            ),
        )
      : entry;
    return new Worker(source, {
      workerData: input,
      env: {},
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 256 },
    });
  }
  private watch(job: Job, worker: Worker) {
    return new Promise<void>((done) => {
      let settled = false;
      const finish = async (code?: Code, bytes?: Uint8Array) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        job.signal.removeEventListener("abort", job.abort);
        try {
          await worker.terminate();
        } catch {
          code = "PRINT_FAILED";
        }
        this.running.delete(job);
        if (code || !bytes) job.reject(failure(code ?? "PRINT_FAILED"));
        else job.resolve(bytes);
        done();
        this.drain();
      };
      const timer = setTimeout(() => void finish("PRINT_TIMEOUT"), 15000);
      job.abort = () => void finish("PRINT_ABORTED");
      job.signal.addEventListener("abort", job.abort, { once: true });
      worker.once("message", ({ bytes, code }) => {
        if (code === "PRINT_OVERFLOW" || code === "PRINT_LIMIT") return void finish(code);
        if (
          !(bytes instanceof Uint8Array) ||
          new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-"
        )
          return void finish("PRINT_FAILED");
        void finish(undefined, bytes);
      });
      worker.once("error", () => void finish("PRINT_FAILED"));
      worker.once("exit", () => void finish("PRINT_FAILED"));
    });
  }
  async onModuleDestroy() {
    this.closed = true;
    for (const job of [...this.waiting, ...this.running.keys()]) {
      job.signal.removeEventListener("abort", job.abort);
      job.abort();
    }
    await Promise.all(this.running.values());
  }
}
