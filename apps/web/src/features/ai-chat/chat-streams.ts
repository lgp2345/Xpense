import type { ChatEvent, ChatMessageStatus } from "@xpense/shared";
import { createStore } from "zustand/vanilla";

type Run = {
  content: string;
  question: string;
  running: boolean;
  status: ChatMessageStatus;
  messageId?: string;
  error?: string;
  requestId: string;
};
type Sender = (signal: AbortSignal, emit: (event: ChatEvent) => void) => Promise<void>;
export function createChatStreams() {
  const store = createStore<Record<string, Run>>(() => ({}));
  const drafts = new Map<string, string>();
  const unread = createStore<Record<string, boolean>>(() => ({}));
  const controllers = new Map<string, AbortController>();
  function clear() {
    for (const ctrl of controllers.values()) ctrl.abort();
    controllers.clear();
    drafts.clear();
    unread.setState({}, true);
    store.setState({}, true);
  }
  return {
    store,
    clear,
    drafts,
    unread,
    async stop(key: string, confirm?: (id: string) => Promise<unknown>) {
      const controller = controllers.get(key);
      const run = store.getState()[key];
      if (!controller || !run) return;
      if (confirm) await confirm(run.requestId);
      if (controllers.get(key) === controller) controller.abort();
    },
    async start(
      key: string,
      question: string,
      send: Sender,
      settled: () => Promise<unknown>,
      requestId: string = crypto.randomUUID(),
    ) {
      if (controllers.has(key)) return;
      const controller = new AbortController();
      controllers.set(key, controller);
      const current = () => controllers.get(key) === controller;
      const patch = (fields: Partial<Run>) => {
        const run = store.getState()[key];
        if (run && current()) store.setState({ [key]: { ...run, ...fields } });
      };
      store.setState({
        [key]: { content: "", question, running: true, status: "generating", requestId },
      });
      try {
        await send(controller.signal, (event) => {
          if (!current()) return;
          if (event.type === "start") patch({ messageId: event.messageId });
          if (event.type === "delta")
            patch({ content: (store.getState()[key]?.content ?? "") + event.text });
          if (event.type === "end") patch({ status: event.status });
        });
      } catch (error) {
        patch(
          controller.signal.aborted
            ? { status: "interrupted" }
            : {
                status: "failed",
                content: "",
                error: error instanceof Error ? error.message : "发送失败，请重试",
              },
        );
      } finally {
        if (current()) {
          if (controller.signal.aborted) patch({ status: "interrupted" });
          patch({ running: false });
          unread.setState({ [key]: true });
          controllers.delete(key);
          await settled();
        }
      }
    },
    forget(key: string) {
      if (controllers.has(key)) return;
      const next = { ...store.getState() };
      delete next[key];
      store.setState(next, true);
    },
  };
}
export type ChatStreams = ReturnType<typeof createChatStreams>;
