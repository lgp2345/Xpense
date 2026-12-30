CREATE TABLE "ai_call_keys" (
	"reply_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"attempt" integer NOT NULL,
	CONSTRAINT "ai_call_keys_reply_id_round_attempt_unique" UNIQUE("reply_id","round","attempt")
);
--> statement-breakpoint
CREATE TABLE "ai_model_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"reply_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"attempt" integer DEFAULT 1 NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"called_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"outcome" text DEFAULT 'running' NOT NULL,
	"input" bigint,
	"output" bigint,
	"cache_hit" bigint,
	"tokens" bigint,
	"price_version_id" uuid,
	"rates" jsonb,
	"cost" numeric(38,8),
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"version" integer DEFAULT 0 NOT NULL,
	"summary_version" integer DEFAULT -1 NOT NULL,
	CONSTRAINT "ai_call_key" UNIQUE("reply_id","round","attempt"),
	CONSTRAINT "ai_cost_state" CHECK (((status in ('pending','unavailable') and cost is null) or (status in ('calculated','estimated') and cost is not null and cost>=0)) and tokens>=0 and input>=0 and output>=0 and cache_hit>=0)
);
--> statement-breakpoint
CREATE TABLE "ai_usage_runs" (
	"id" uuid PRIMARY KEY,
	"organization_id" uuid,
	"period_id" uuid,
	"user_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"local_date" text NOT NULL,
	"accepted_at" timestamp with time zone NOT NULL,
	"counted" boolean DEFAULT false NOT NULL,
	CONSTRAINT "ai_payer" CHECK ((organization_id is null)=(period_id is null))
);
--> statement-breakpoint
CREATE TABLE "ai_conversation_usage" (
	"organization_id" uuid,
	"user_id" uuid NOT NULL,
	"period_id" uuid,
	"tokens" bigint NOT NULL,
	"calls" integer NOT NULL,
	"messages" integer NOT NULL,
	"conversation_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"last_used_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ai_conversation_usage_organization_id_user_id_period_id_conversation_id_unique" UNIQUE NULLS NOT DISTINCT("organization_id","user_id","period_id","conversation_id")
);
--> statement-breakpoint
CREATE TABLE "ai_model_cost_days" (
	"organization_id" uuid,
	"beijing_date" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"price_version_id" uuid,
	"status" text NOT NULL,
	"calls" integer NOT NULL,
	"tokens" bigint NOT NULL,
	"cost" numeric(38,8),
	CONSTRAINT "ai_daily_cost" UNIQUE NULLS NOT DISTINCT("organization_id","beijing_date","provider","model","price_version_id","status")
);
--> statement-breakpoint
CREATE TABLE "ai_usage_days" (
	"organization_id" uuid,
	"user_id" uuid NOT NULL,
	"period_id" uuid,
	"tokens" bigint NOT NULL,
	"calls" integer NOT NULL,
	"messages" integer NOT NULL,
	"local_date" text NOT NULL,
	"scope" text NOT NULL,
	CONSTRAINT "ai_usage_days_organization_id_user_id_period_id_local_date_scope_unique" UNIQUE NULLS NOT DISTINCT("organization_id","user_id","period_id","local_date","scope")
);
--> statement-breakpoint
CREATE TABLE "ai_cost_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"call_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"request_id" text NOT NULL,
	"reason" text NOT NULL,
	"action" text NOT NULL,
	"tokens" bigint,
	"result" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_purge_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"months" integer NOT NULL,
	"removed" integer NOT NULL,
	"cutoff" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_retention_settings" (
	"id" integer PRIMARY KEY,
	"months" integer DEFAULT 12 NOT NULL,
	"version" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ai_call_state" ON "ai_model_calls" ("status","called_at");--> statement-breakpoint
CREATE INDEX "ai_run_owner" ON "ai_usage_runs" ("organization_id","user_id","period_id");--> statement-breakpoint
ALTER TABLE "ai_model_calls" ADD CONSTRAINT "ai_model_calls_reply_id_ai_usage_runs_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "ai_usage_runs"("id");--> statement-breakpoint
ALTER TABLE "ai_model_calls" ADD CONSTRAINT "ai_model_calls_price_version_id_ai_prices_id_fkey" FOREIGN KEY ("price_version_id") REFERENCES "ai_prices"("id");--> statement-breakpoint
ALTER TABLE "ai_usage_runs" ADD CONSTRAINT "ai_usage_runs_HSKpgKP6Emiv_fkey" FOREIGN KEY ("organization_id","period_id") REFERENCES "ai_periods"("organization_id","id");