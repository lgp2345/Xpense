import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { EventKind, SpanContext } from "../logging/log-event.js";

type LogIdentity = {
  userId: string;
  organizationId: string | null;
  space: "platform" | "organization";
};
const identities = new WeakMap<SpanContext, LogIdentity>();
const storage = new AsyncLocalStorage<SpanContext>();

function runSpan<T>(
  kind: EventKind,
  requestId: string | null,
  parent: SpanContext | undefined,
  work: (span: SpanContext) => T,
): T {
  const identity = parent && identities.get(parent);
  const span = Object.freeze({
    ...identity,
    kind,
    requestId,
    traceId: parent?.traceId ?? randomUUID(),
    spanId: randomUUID(),
    parentSpanId: parent?.spanId ?? null,
  });
  if (identity) identities.set(span, identity);
  return storage.run(span, work, span);
}

export const requestContext = {
  run<T>(requestId: string, callback: (span: SpanContext) => T): T {
    return runSpan("request", requestId, undefined, callback);
  },
  bindIdentity({
    userId,
    organizationId,
    accessScope,
  }: {
    userId: string;
    organizationId: string | null;
    accessScope: "organization" | "platform";
  }) {
    const span = storage.getStore();
    if (span) identities.set(span, { userId, organizationId, space: accessScope });
  },
  getRequestId(): string | null {
    return storage.getStore()?.requestId ?? null;
  },
  resume<T>(span: SpanContext, work: () => T): T {
    return storage.run(span, work);
  },
  currentSpan(): SpanContext | null {
    return storage.getStore() ?? null;
  },
  withChildSpan<T>(kind: EventKind, work: (span: SpanContext) => T): T {
    const parent = storage.getStore();
    return runSpan(kind, parent?.requestId ?? null, parent, work);
  },
};

const suppressedSql = new AsyncLocalStorage<boolean>();
export function withoutSqlLogging<T>(work: () => T): T {
  return suppressedSql.run(true, work);
}
export function sqlLoggingSuppressed() {
  return suppressedSql.getStore() === true;
}
