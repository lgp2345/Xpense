export type EventKind = "request" | "http" | "ai" | "tool" | "sql" | "operation" | "task";
export type SpanContext = Readonly<{
  requestId: string | null;
  traceId: string;
  spanId: string;
  parentSpanId: string | null;
  kind: EventKind;
}>;
export type Outcome = "completed" | "failed" | "aborted";
export type Preview =
  | { state: "disabled" | "missing" }
  | { state: "captured"; value: unknown; truncated: boolean; originalBytes: number | null };
type EventMetadata = SpanContext & {
  userId?: string;
  organizationId?: string | null;
  space?: string;
  service?: string;
  model?: string;
  finishReason?: string;
  firstTokenMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  method?: string;
  route?: string;
  startedAt: number;
  durationMs: number;
  outcome: Outcome;
  statusCode?: number;
  exceptional: boolean;
  slow: boolean;
};
export type RawEvent = EventMetadata & {
  request?: unknown;
  response?: unknown;
  responseTruncated?: boolean;
  error?: unknown;
};
export type SafeEvent = EventMetadata & {
  request: Preview;
  response: Preview;
  diagnostic?: Preview;
};
