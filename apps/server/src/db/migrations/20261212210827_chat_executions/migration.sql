CREATE TABLE "chat_executions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"task_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"owner_id" uuid NOT NULL,
	"organization_id" uuid,
	"action" text NOT NULL,
	"request_id" uuid NOT NULL,
	"result_id" uuid NOT NULL,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "chat_execution_once" ON "chat_executions" ("task_id","revision");--> statement-breakpoint
ALTER TABLE "chat_executions" ADD CONSTRAINT "chat_executions_owner_id_users_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "chat_executions" ADD CONSTRAINT "chat_executions_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");