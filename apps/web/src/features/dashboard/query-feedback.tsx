import { Button } from "@/components/ui/button";
export function QueryFeedback({
  label,
  failed,
  retry,
}: {
  label: string;
  failed: boolean;
  retry: () => void;
}) {
  return failed ? (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
      {label}加载失败。
      <Button variant="outline" size="sm" onClick={retry}>
        重试
      </Button>
    </div>
  ) : (
    <p role="status" className="text-sm text-muted-foreground">
      正在加载{label}…
    </p>
  );
}
