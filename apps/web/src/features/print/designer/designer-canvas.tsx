import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { type DesignerHandle, mountDesigner } from "./designer-loader";
import type { DesignSession } from "./use-design-session";
export function DesignerCanvas({
  ref,
  session,
  onSave,
}: {
  ref: Ref<DesignerHandle>;
  session: DesignSession;
  onSave: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef({ session, onSave });
  latest.current = { session, onSave };
  const [handle, setHandle] = useState<DesignerHandle | null>(null);
  const [failed, setFailed] = useState("");
  const [attempt, setAttempt] = useState(0);
  const identity = `${session.revision}-${attempt}`;
  useImperativeHandle(ref, () => handle as DesignerHandle, [handle]);
  useEffect(() => {
    const container = host.current;
    if (!container || container.dataset.instance !== identity) return;
    const controller = new AbortController();
    let instance: DesignerHandle | undefined;
    setHandle(null);
    setFailed("");
    void mountDesigner(
      container,
      latest.current.session,
      () => latest.current.onSave(),
      controller.signal,
    )
      .then((next) => {
        if (controller.signal.aborted) {
          next.destroy();
          return;
        }
        instance = next;
        setHandle(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed("设计器加载失败");
      });
    return () => {
      controller.abort();
      instance?.destroy();
    };
  }, [identity]);
  useEffect(() => {
    handle?.update(session);
  }, [handle, session]);
  return (
    <div className="relative h-full min-h-96 min-w-0 overflow-auto rounded-md border">
      {!handle && (
        <div
          role="status"
          className="absolute inset-0 grid place-content-center text-sm text-muted-foreground"
        >
          {failed ? (
            <Button variant="outline" onClick={() => setAttempt((v) => v + 1)}>
              设计器加载失败，点击重试
            </Button>
          ) : (
            "正在加载设计器…"
          )}
        </div>
      )}
      <div
        key={identity}
        data-instance={identity}
        className="h-full min-h-96 min-w-[760px]"
        ref={host}
      />
    </div>
  );
}
