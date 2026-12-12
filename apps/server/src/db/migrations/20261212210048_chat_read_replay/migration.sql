ALTER TABLE "chat_messages" ADD COLUMN "origin_question_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "source_message_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "read_queries" jsonb;