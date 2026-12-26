export function PdfViewer({
  url,
  onReady,
  onError,
}: {
  url: string;
  onReady: () => void;
  onError: () => void;
}) {
  return (
    <iframe
      title="收款单 PDF 预览"
      data-print-pdf=""
      className="size-full border-0"
      src={url}
      onLoad={onReady}
      onError={onError}
    />
  );
}
