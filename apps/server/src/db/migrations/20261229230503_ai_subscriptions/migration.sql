CREATE TABLE "ai_commands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"request_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"result" jsonb,
	CONSTRAINT "ai_command_once" UNIQUE NULLS NOT DISTINCT("actor_id","organization_id","action","request_id")
);
--> statement-breakpoint
CREATE TABLE "ai_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"timezone" text NOT NULL,
	"anchor_day" integer NOT NULL,
	"local_start" date NOT NULL,
	"local_end" date NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"month_tokens" bigint NOT NULL,
	"subscription_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"base_tokens" bigint NOT NULL,
	CONSTRAINT "ai_period_scope" UNIQUE("organization_id","id"),
	CONSTRAINT "ai_period_contract_scope" UNIQUE("organization_id","subscription_id","id"),
	CONSTRAINT "ai_period_ordinal" UNIQUE("subscription_id","ordinal"),
	CONSTRAINT "ai_period_terms" CHECK ("ordinal">0 AND "anchor_day" BETWEEN 1 AND 31 AND "month_tokens">=0 AND "base_tokens">=0),
	CONSTRAINT "ai_period_dates" CHECK ("start_at"<"end_at" AND "local_start"<"local_end")
);
--> statement-breakpoint
CREATE TABLE "ai_service_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"subscription_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"version" integer NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"details" jsonb DEFAULT '{}' NOT NULL,
	CONSTRAINT "ai_service_version" UNIQUE("organization_id","version"),
	CONSTRAINT "ai_service_action" CHECK ("version">0 AND ("action"<>'pause' OR length(trim("reason"))>0))
);
--> statement-breakpoint
CREATE TABLE "ai_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"timezone" text NOT NULL,
	"anchor_day" integer NOT NULL,
	"local_start" date NOT NULL,
	"local_end" date NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"month_tokens" bigint NOT NULL,
	"previous_id" uuid,
	"months" integer NOT NULL,
	"rent_fen" bigint NOT NULL,
	"due_fen" bigint NOT NULL,
	"effective_end" timestamp with time zone NOT NULL,
	"payment_version" integer DEFAULT 1 NOT NULL,
	"actor_id" uuid NOT NULL,
	CONSTRAINT "ai_subscription_scope" UNIQUE("organization_id","id"),
	CONSTRAINT "ai_subscription_terms" CHECK ("anchor_day" BETWEEN 1 AND 31 AND "months">0 AND "month_tokens">=0 AND "rent_fen">=0 AND "due_fen"="rent_fen"*"months" AND "payment_version">0),
	CONSTRAINT "ai_subscription_dates" CHECK ("local_start"<"local_end" AND "start_at"<"end_at" AND "effective_end" BETWEEN "start_at" AND "end_at")
);
--> statement-breakpoint
CREATE TABLE "ai_payment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"amount_fen" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid NOT NULL,
	"original_event_id" uuid,
	"kind" text NOT NULL,
	"business_date" date NOT NULL,
	"service_end" date,
	"reason" text NOT NULL,
	CONSTRAINT "ai_payment_scope" UNIQUE("organization_id","subscription_id","id"),
	CONSTRAINT "ai_payment_version" UNIQUE("subscription_id","version"),
	CONSTRAINT "ai_payment_amount" CHECK ("amount_fen">=0 AND "version">0 AND ("kind"<>'refund' OR "amount_fen">0)),
	CONSTRAINT "ai_payment_kind" CHECK ((("kind" IN ('receipt','refund') AND "original_event_id" IS NULL) OR ("kind" IN ('correct-receipt','correct-refund') AND "original_event_id" IS NOT NULL)) AND ("kind" IN ('receipt','correct-receipt'))=("service_end" IS NULL) AND ("kind"='receipt' OR length(trim("reason"))>0))
);
--> statement-breakpoint
CREATE TABLE "ai_revenue_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"amount_fen" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source_event_id" uuid NOT NULL,
	"period_id" uuid,
	"local_date" date NOT NULL,
	"beijing_date" date NOT NULL,
	CONSTRAINT "ai_revenue_once" UNIQUE NULLS NOT DISTINCT("subscription_id","version","period_id","local_date")
);
--> statement-breakpoint
CREATE TABLE "ai_quota_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"period_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"selection" jsonb NOT NULL,
	"preview" jsonb NOT NULL,
	"outcome" jsonb,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "ai_quota_batch_scope" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "ai_quota_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"period_id" uuid,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"batch_id" uuid,
	"version" integer NOT NULL,
	"layer" text NOT NULL,
	"duration" text NOT NULL,
	"remark" text NOT NULL,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_quota_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"period_id" uuid,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"layer" text NOT NULL,
	"limit" bigint,
	"version" integer NOT NULL,
	CONSTRAINT "ai_quota_rule_scope" CHECK (("layer"='organization' OR ("layer"='platform' AND "period_id" IS NULL)) AND "version">0 AND "limit">=0)
);
--> statement-breakpoint
CREATE INDEX "ai_period_timeline" ON "ai_periods" ("organization_id","start_at","end_at");--> statement-breakpoint
CREATE INDEX "ai_subscription_timeline" ON "ai_subscriptions" ("organization_id","start_at","effective_end");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_payment_receipt" ON "ai_payment_events" ("subscription_id") WHERE "kind"='receipt';--> statement-breakpoint
CREATE INDEX "ai_payment_calendar" ON "ai_payment_events" ("business_date","organization_id");--> statement-breakpoint
CREATE INDEX "ai_revenue_calendar" ON "ai_revenue_days" ("beijing_date","organization_id");--> statement-breakpoint
CREATE INDEX "ai_quota_change_history" ON "ai_quota_changes" ("organization_id","user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_quota_permanent" ON "ai_quota_rules" ("organization_id","user_id","layer") WHERE "period_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_quota_temporary" ON "ai_quota_rules" ("organization_id","user_id","layer","period_id") WHERE "period_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_commands" ADD CONSTRAINT "ai_commands_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "ai_commands" ADD CONSTRAINT "ai_commands_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "ai_periods" ADD CONSTRAINT "ai_periods_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "ai_periods" ADD CONSTRAINT "ai_period_subscription_fk" FOREIGN KEY ("organization_id","subscription_id") REFERENCES "ai_subscriptions"("organization_id","id");--> statement-breakpoint
ALTER TABLE "ai_service_events" ADD CONSTRAINT "ai_service_events_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "ai_service_events" ADD CONSTRAINT "ai_service_events_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "ai_service_events" ADD CONSTRAINT "ai_service_contract_fk" FOREIGN KEY ("organization_id","subscription_id") REFERENCES "ai_subscriptions"("organization_id","id");--> statement-breakpoint
ALTER TABLE "ai_subscriptions" ADD CONSTRAINT "ai_subscriptions_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "ai_subscriptions" ADD CONSTRAINT "ai_subscriptions_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "ai_subscriptions" ADD CONSTRAINT "ai_subscription_previous_fk" FOREIGN KEY ("organization_id","previous_id") REFERENCES "ai_subscriptions"("organization_id","id");--> statement-breakpoint
ALTER TABLE "ai_payment_events" ADD CONSTRAINT "ai_payment_events_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "ai_payment_events" ADD CONSTRAINT "ai_payment_contract_fk" FOREIGN KEY ("organization_id","subscription_id") REFERENCES "ai_subscriptions"("organization_id","id");--> statement-breakpoint
ALTER TABLE "ai_payment_events" ADD CONSTRAINT "ai_payment_source_fk" FOREIGN KEY ("organization_id","subscription_id","original_event_id") REFERENCES "ai_payment_events"("organization_id","subscription_id","id");--> statement-breakpoint
ALTER TABLE "ai_revenue_days" ADD CONSTRAINT "ai_revenue_source_fk" FOREIGN KEY ("organization_id","subscription_id","source_event_id") REFERENCES "ai_payment_events"("organization_id","subscription_id","id");--> statement-breakpoint
ALTER TABLE "ai_revenue_days" ADD CONSTRAINT "ai_revenue_period_fk" FOREIGN KEY ("organization_id","subscription_id","period_id") REFERENCES "ai_periods"("organization_id","subscription_id","id");--> statement-breakpoint
ALTER TABLE "ai_quota_batches" ADD CONSTRAINT "ai_quota_batches_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "ai_quota_batches" ADD CONSTRAINT "ai_quota_batches_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "ai_quota_batches" ADD CONSTRAINT "ai_quota_batch_period_fk" FOREIGN KEY ("organization_id","period_id") REFERENCES "ai_periods"("organization_id","id");--> statement-breakpoint
ALTER TABLE "ai_quota_changes" ADD CONSTRAINT "ai_quota_changes_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "ai_quota_changes" ADD CONSTRAINT "ai_quota_changes_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "ai_quota_changes" ADD CONSTRAINT "ai_quota_changes_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "ai_quota_changes" ADD CONSTRAINT "ai_change_batch_fk" FOREIGN KEY ("organization_id","batch_id") REFERENCES "ai_quota_batches"("organization_id","id");--> statement-breakpoint
ALTER TABLE "ai_quota_changes" ADD CONSTRAINT "ai_change_period_fk" FOREIGN KEY ("organization_id","period_id") REFERENCES "ai_periods"("organization_id","id");--> statement-breakpoint
ALTER TABLE "ai_quota_rules" ADD CONSTRAINT "ai_quota_rules_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "ai_quota_rules" ADD CONSTRAINT "ai_quota_rules_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "ai_quota_rules" ADD CONSTRAINT "ai_quota_rules_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "ai_quota_rules" ADD CONSTRAINT "ai_quota_period_fk" FOREIGN KEY ("organization_id","period_id") REFERENCES "ai_periods"("organization_id","id");