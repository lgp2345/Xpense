CREATE TABLE "chat_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"message_id" uuid NOT NULL,
	"source" text NOT NULL,
	"filters" jsonb NOT NULL,
	"columns" text[] NOT NULL,
	"rows" jsonb NOT NULL,
	"total" integer NOT NULL,
	"totals" jsonb NOT NULL,
	"truncated" boolean NOT NULL,
	"queried_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_snapshot_limit" CHECK (jsonb_array_length("rows") <= 500 AND jsonb_array_length("rows") <= "total")
);
--> statement-breakpoint
CREATE INDEX "chat_snapshot_message_idx" ON "chat_snapshots" ("message_id","queried_at");--> statement-breakpoint
ALTER TABLE "chat_snapshots" ADD CONSTRAINT "chat_snapshots_message_id_chat_messages_id_fkey" FOREIGN KEY ("message_id") REFERENCES "chat_messages"("id") ON DELETE CASCADE;