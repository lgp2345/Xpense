import { z } from "zod";

const fields = z.array(z.strictObject({ label: z.string(), value: z.string() }));
const snapshot = {
  snapshotId: z.uuid().optional(),
  total: z.int().nonnegative().optional(),
  truncated: z.boolean().optional(),
  queriedAt: z.iso.datetime().optional(),
};
/** 只接受声明过的展示数据，卡片不能指定执行方法或请求地址。 */
export const chatBlockSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("choice"),
    snapshotId: z.uuid(),
    options: z.array(z.strictObject({ ordinal: z.int().positive(), label: z.string() })),
  }),
  z.strictObject({ type: z.literal("detail"), fields, ...snapshot }),
  z
    .strictObject({
      type: z.literal("table"),
      columns: z.array(z.string()).min(1),
      rows: z.array(z.array(z.string())),
      ...snapshot,
    })
    .refine((t) => t.rows.every((row) => row.length === t.columns.length)),
  z.strictObject({ type: z.literal("stats"), fields, ...snapshot }),
  z.strictObject({
    type: z.literal("chart"),
    kind: z.enum(["line", "bar", "pie"]),
    points: z.array(z.strictObject({ label: z.string(), value: z.number() })),
    ...snapshot,
  }),
  z.strictObject({
    type: z.literal("preview"),
    taskId: z.uuid(),
    revision: z.int().positive(),
    fields,
  }),
  z.strictObject({ type: z.literal("result"), taskId: z.uuid(), message: z.string() }),
  z.strictObject({ type: z.literal("error"), message: z.string() }),
]);
export type ChatBlock = z.output<typeof chatBlockSchema>;
export const chatSpaces = ["personal", "organization", "platform"] as const;
export type ChatSpace = (typeof chatSpaces)[number];
export type ChatMessageStatus = "generating" | "completed" | "interrupted" | "failed";
export type ChatConversation = { id: string; title: string; updatedAt: string };
export type ChatMessage = {
  id: string;
  blocks?: ChatBlock[];
  originQuestionId?: string;
  sourceMessageId?: string;
  canRegenerate?: boolean;
  sequence: number;
  role: "user" | "assistant";
  content: string;
  status: ChatMessageStatus;
  clientRequestId: string;
};
export type ChatHistory = { items: ChatMessage[]; beforeSequence: number | null };
export type ChatSend = {
  protocolVersion?: 2;
  space: ChatSpace;
  conversationId: string;
  clientRequestId: string;
} & (
  | { text: string; reference?: { snapshotId: string; ordinal: number } }
  | { retryMessageId: string }
  | { regenerateMessageId: string }
);
export type ChatEvent =
  | { type: "start"; conversationId: string; messageId: string; clientRequestId: string }
  | { type: "block"; messageId: string; block: ChatBlock }
  | { type: "progress"; messageId: string; text: string }
  | { type: "delta"; text: string }
  | { type: "end"; status: Exclude<ChatMessageStatus, "generating"> };

export type ChatTaskAction = "entry.create" | "entry.update" | "entry.delete" | "contract.create";
export type ChatTaskStatus = "draft" | "pending" | "completed" | "expired" | "cancelled";
export type ChatParameterOrigin =
  | "user"
  | "edited"
  | "computed"
  | "linked"
  | "default"
  | "inferred";
export type ChatTaskPreview = {
  id: string;
  conversationId: string | null;
  revision: number;
  action: ChatTaskAction;
  status: ChatTaskStatus;
  values: Record<string, unknown>;
  origins: Record<string, ChatParameterOrigin>;
  lastEditedAt: string;
};
