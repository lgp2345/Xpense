CREATE TABLE "chat_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"conversation_id" uuid,
	"action" text NOT NULL,
	"items" jsonb NOT NULL,
	"batch_size" integer NOT NULL,
	"cursor" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"lease_id" uuid,
	"lease_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "chat_batch_queue_idx" ON "chat_batches" ("status","lease_until","created_at");--> statement-breakpoint
ALTER TABLE "chat_batches" ADD CONSTRAINT "chat_batches_owner_id_users_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "chat_batches" ADD CONSTRAINT "chat_batches_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "chat_batches" ADD CONSTRAINT "chat_batches_conversation_id_chat_conversations_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id") ON DELETE SET NULL;