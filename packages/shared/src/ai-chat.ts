export const chatSpaces = ["personal", "organization", "platform"] as const;
export type ChatSpace = (typeof chatSpaces)[number];
export type ChatMessageStatus = "generating" | "completed" | "interrupted" | "failed";
export type ChatConversation = { id: string; title: string; updatedAt: string };
export type ChatMessage = {
  id: string;
  sequence: number;
  role: "user" | "assistant";
  content: string;
  status: ChatMessageStatus;
  clientRequestId: string;
};
export type ChatHistory = { items: ChatMessage[]; beforeSequence: number | null };
export type ChatSend = { space: ChatSpace; conversationId: string; clientRequestId: string } & (
  | { text: string }
  | { retryMessageId: string }
);
export type ChatEvent =
  | { type: "start"; conversationId: string; messageId: string; clientRequestId: string }
  | { type: "delta"; text: string }
  | { type: "end"; status: Exclude<ChatMessageStatus, "generating"> };
