import type { PrintLayout, ReceiptData } from "@xpense/shared";
import { useEffect, useState } from "react";
import { pages } from "./pagination";
import "./receipt-print.css";

export function ReceiptPreview({ layout, data }: { layout: PrintLayout; data: ReceiptData }) {
  return <PdfPages key={JSON.stringify([layout, data])} layout={layout} data={data} />;
}
function PdfPages(props: { layout: PrintLayout; data: ReceiptData }) {
  const [{ layout, data }] = useState(props);
  const [ready, setReady] = useState<{ sheets: ReturnType<typeof pages>; urls: string[] }>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let release: (() => void) | undefined;
    async function render() {
      const sheets = pages(layout, data);
      const { renderSheets } = await import("./receipt-pdf");
      if (!active) return;
      const result = await renderSheets(layout, sheets);
      if (!active) return result.dispose();
      release = result.dispose;
      setReady({ sheets, urls: result.urls });
    }
    const timer = setTimeout(() => {
      void render().catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "PDF 预览生成失败");
      });
    }, 120);
    return () => {
      clearTimeout(timer);
      active = false;
      release?.();
    };
  }, [layout, data]);
  if (error) return <p role="alert">{error}</p>;
  if (!ready) return <p role="status">正在生成 PDF 预览…</p>;
  const { sheets, urls } = ready;
  return (
    <section className="overflow-auto bg-muted p-3 rounded-lg space-y-4" aria-label="逐页预览">
      {sheets.map((page, i) => (
        <section key={page.blocks.map((b) => b.kind + b.index).join("-")}>
          <p className="mb-2 text-center text-xs text-muted-foreground">
            第 {i + 1} / {sheets.length} 页
          </p>
          <article
            className="receipt-paper"
            style={{
              width: `${layout.width}mm`,
              height: `${layout.height ?? page.used + layout.margin * 2}mm`,
              padding: `${layout.margin}mm`,
            }}
          >
            <img
              className="absolute inset-0 size-full"
              src={urls[i]}
              alt={`收款单第 ${i + 1} 页`}
            />
            <div className="opacity-0 pointer-events-none">
              {page.blocks.map((block) => (
                <div
                  key={block.kind + block.index}
                  className="receipt-line"
                  data-kind={block.kind}
                  style={{ height: `${block.height}mm` }}
                >
                  {block.cells.map((c) => (
                    <span
                      key={c.x}
                      style={{ left: `${c.x}%`, width: `${c.width}%`, fontSize: `${c.size}pt` }}
                    >
                      {c.text}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </article>
        </section>
      ))}
    </section>
  );
}
export function printableSheets(container: HTMLElement) {
  const sheets = container.querySelectorAll<HTMLElement>(".receipt-paper");
  const first = sheets[0];
  if (!first) throw new Error("请等待 PDF 预览生成后再打印");
  for (const sheet of sheets) {
    if (
      [...sheet.querySelectorAll("span")].some(
        (cell) =>
          cell.scrollHeight > cell.clientHeight + 1 || cell.scrollWidth > cell.clientWidth + 1,
      )
    )
      throw new Error("内容超出打印区域，请核对纸型与字体");
  }
  return { sheets, first };
}
/** 只打印当前已核对的纸面。将副本放到 body 下，隔离弹窗、导航和其它已缓存页面。 */
export function printSheets(container: HTMLElement) {
  const { sheets, first } = printableSheets(container);
  const root = document.createElement("div");
  root.className = "receipt-print-root";
  const style = document.createElement("style");
  style.textContent = `@page {size:${first.style.width} ${first.style.height}; margin:0}`;
  root.append(style);
  for (const sheet of sheets) {
    root.append(sheet.cloneNode(true));
  }
  document.body.append(root);
  try {
    window.print();
  } finally {
    root.remove();
  }
}
