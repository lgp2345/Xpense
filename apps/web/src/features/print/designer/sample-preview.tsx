import { type PrintDraft, renderDocument, type SampleKind, sampleFor } from "@xpense/shared";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PdfViewer } from "../preview/pdf-viewer";
import { loadBrowserRuntime } from "./browser-runtime";

const kinds = {
  normal: "常规数据",
  long: "长文本",
  multi: "多页明细",
  empty: "空明细",
  zero: "零金额",
} satisfies Record<SampleKind, string>;
export function SamplePreview({ draft }: { draft: PrintDraft }) {
  const [kind, setKind] = useState<SampleKind>("normal");

  const [retry, setRetry] = useState(0);
  return (
    <SampleResult
      key={retry}
      draft={draft}
      kind={kind}
      setKind={setKind}
      retry={() => setRetry((v) => v + 1)}
    />
  );
}
function SampleResult({
  draft,
  kind,
  setKind,
  retry,
}: {
  draft: PrintDraft;
  kind: SampleKind;
  setKind: (v: SampleKind) => void;
  retry: () => void;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let disposed = false;
    let objectUrl = "";
    setUrl("");
    setError("");
    async function generate() {
      const runtime = await loadBrowserRuntime();
      if (disposed) return;
      const bytes = await renderDocument(
        runtime,
        structuredClone(draft),
        sampleFor(draft.sceneCode, kind),
      );
      if (disposed) return;
      objectUrl = URL.createObjectURL(
        new Blob([Uint8Array.from(bytes)], { type: "application/pdf" }),
      );
      setUrl(objectUrl);
    }
    void generate().catch((e) => {
      if (!disposed) setError(e instanceof Error ? e.message : "预览生成失败");
    });
    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [draft, kind]);
  return (
    <section className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <Select
          value={kind}
          onValueChange={(v) => {
            if (Object.hasOwn(kinds, v)) setKind(v as SampleKind);
          }}
        >
          <SelectTrigger aria-label="模拟数据">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(kinds).map(([v, label]) => (
              <SelectItem key={v} value={v}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        模拟预览仅使用虚构数据
      </div>
      {error ? (
        <div role="alert">
          {error}{" "}
          <Button variant="outline" onClick={retry}>
            重试
          </Button>
        </div>
      ) : url ? (
        <PdfViewer url={url} onReady={() => undefined} onError={() => setError("预览打开失败")} />
      ) : (
        <p role="status">正在生成模拟预览…</p>
      )}
    </section>
  );
}
