CREATE TABLE "operation_logs" (
	"id" uuid PRIMARY KEY,
	"trace_id" uuid,
	"request_id" text,
	"actor_user_id" uuid,
	"organization_id" uuid,
	"space" text,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text,
	"result" text NOT NULL,
	"changes" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "operation_logs_time_idx" ON "operation_logs" ("created_at","id");--> statement-breakpoint
CREATE INDEX "operation_logs_target_idx" ON "operation_logs" ("target_type","target_id","created_at");--> statement-breakpoint
CREATE INDEX "operation_logs_actor_idx" ON "operation_logs" ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "operation_logs_trace_idx" ON "operation_logs" ("trace_id");--> statement-breakpoint
CREATE INDEX "operation_logs_expiry_idx" ON "operation_logs" ("expires_at");