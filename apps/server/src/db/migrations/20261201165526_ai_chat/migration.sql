CREATE TABLE "chat_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"space" text NOT NULL,
	"organization_id" uuid,
	"title" text DEFAULT '新会话' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_space_check" CHECK (("space" = 'organization' AND "organization_id" IS NOT NULL) OR ("space" IN ('personal','platform') AND "organization_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"conversation_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"client_request_id" uuid NOT NULL,
	"role" text NOT NULL,
	"status" text NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_message_status_check" CHECK (("role"='user' AND "status"='completed') OR ("role"='assistant' AND "status" IN ('generating','completed','failed','interrupted')))
);
--> statement-breakpoint
CREATE INDEX "chat_space_list_idx" ON "chat_conversations" ("user_id","space","organization_id","updated_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "chat_message_order_idx" ON "chat_messages" ("conversation_id","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "chat_request_idx" ON "chat_messages" ("conversation_id","client_request_id","role");--> statement-breakpoint
CREATE UNIQUE INDEX "chat_active_idx" ON "chat_messages" ("conversation_id") WHERE "status" = 'generating';--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_id_chat_conversations_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id");