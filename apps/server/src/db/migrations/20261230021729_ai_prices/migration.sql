CREATE TABLE "ai_prices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"effective_at" timestamp with time zone NOT NULL,
	"terms" jsonb NOT NULL,
	"actor_id" uuid NOT NULL,
	CONSTRAINT "ai_price_version" UNIQUE("provider","model","effective_at")
);
