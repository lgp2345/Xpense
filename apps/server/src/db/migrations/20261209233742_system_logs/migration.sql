CREATE TABLE "system_log_details" (
	"log_id" uuid PRIMARY KEY,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_logs" (
	"id" uuid PRIMARY KEY,
	"request_id" text,
	"trace_id" uuid NOT NULL,
	"span_id" uuid NOT NULL UNIQUE,
	"parent_span_id" uuid,
	"category" text NOT NULL,
	"level" text NOT NULL,
	"status" text NOT NULL,
	"is_error" boolean NOT NULL,
	"is_slow" boolean NOT NULL,
	"user_id" uuid,
	"organization_id" uuid,
	"space" text,
	"method" text,
	"route" text,
	"http_status" integer,
	"service" text,
	"model" text,
	"first_token_ms" double precision,
	"input_tokens" integer,
	"output_tokens" integer,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"duration_ms" double precision NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "system_logs_time_idx" ON "system_logs" ("started_at","id");--> statement-breakpoint
CREATE INDEX "system_logs_trace_idx" ON "system_logs" ("trace_id","started_at");--> statement-breakpoint
CREATE INDEX "system_logs_request_idx" ON "system_logs" ("request_id","started_at");--> statement-breakpoint
CREATE INDEX "system_logs_category_idx" ON "system_logs" ("category","started_at");--> statement-breakpoint
CREATE INDEX "system_logs_error_idx" ON "system_logs" ("is_error","started_at");--> statement-breakpoint
CREATE INDEX "system_logs_org_idx" ON "system_logs" ("organization_id","started_at");--> statement-breakpoint
CREATE INDEX "system_logs_user_idx" ON "system_logs" ("user_id","started_at");--> statement-breakpoint
CREATE INDEX "system_logs_expiry_idx" ON "system_logs" ("expires_at");--> statement-breakpoint
ALTER TABLE "system_log_details" ADD CONSTRAINT "system_log_details_log_id_system_logs_id_fkey" FOREIGN KEY ("log_id") REFERENCES "system_logs"("id") ON DELETE CASCADE;