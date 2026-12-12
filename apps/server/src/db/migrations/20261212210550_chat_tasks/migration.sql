CREATE TABLE "chat_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner_id" uuid NOT NULL,
	"organization_id" uuid,
	"conversation_id" uuid,
	"action" text NOT NULL,
	"status" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"values" jsonb NOT NULL,
	"origins" jsonb NOT NULL,
	"last_edited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "chat_task_revision" CHECK ("revision" > 0),
	CONSTRAINT "chat_task_contract_scope" CHECK ("action" <> 'contract.create' OR "organization_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX "chat_tasks_owner_idx" ON "chat_tasks" ("owner_id","organization_id","status","last_edited_at");--> statement-breakpoint
ALTER TABLE "chat_tasks" ADD CONSTRAINT "chat_tasks_owner_id_users_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "chat_tasks" ADD CONSTRAINT "chat_tasks_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "chat_tasks" ADD CONSTRAINT "chat_tasks_conversation_id_chat_conversations_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id") ON DELETE SET NULL;