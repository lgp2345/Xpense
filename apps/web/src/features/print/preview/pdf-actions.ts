export function downloadPdf(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}
export function printPdf(url: string) {
  const frame = Array.from(
    document.querySelectorAll<HTMLIFrameElement>("iframe[data-print-pdf]"),
  ).find((frame) => frame.src === url);
  try {
    if (frame?.contentWindow) {
      frame.contentWindow.print();
      return;
    }
  } catch {
    // 部分浏览器由独立 PDF 插件接管打印。
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
