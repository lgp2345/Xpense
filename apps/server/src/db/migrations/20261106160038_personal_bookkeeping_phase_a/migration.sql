CREATE TABLE "personal_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"original_entry_id" uuid,
	"amount_minor" bigint NOT NULL,
	"currency_code" text DEFAULT 'CNY' NOT NULL,
	"category_key" text NOT NULL,
	"occurred_on" date NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "personal_entries_amount_check" CHECK ("amount_minor" BETWEEN 1 AND 9007199254740991),
	CONSTRAINT "personal_entries_currency_check" CHECK ("currency_code" = 'CNY'),
	CONSTRAINT "personal_entries_date_check" CHECK ("occurred_on" BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
	CONSTRAINT "personal_entries_note_check" CHECK ("note" IS NULL OR char_length("note") <= 500),
	CONSTRAINT "personal_entries_kind_category_check" CHECK (("kind" = 'income' AND "category_key" IN ('salary','bonus','other-income')) OR ("kind" IN ('expense','refund') AND "category_key" IN ('food','transport','shopping','housing','health','education','entertainment','other-expense'))),
	CONSTRAINT "personal_entries_refund_check" CHECK (("kind" = 'refund' AND "original_entry_id" IS NOT NULL AND "original_entry_id" <> "id") OR ("kind" IN ('income','expense') AND "original_entry_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX "personal_entries_date_idx" ON "personal_entries" ("user_id","occurred_on","id") WHERE "deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "personal_entries_filter_idx" ON "personal_entries" ("user_id","kind","category_key","occurred_on") WHERE "deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "personal_entries_refund_idx" ON "personal_entries" ("user_id","original_entry_id") WHERE "deleted_at" IS NULL AND "kind" = 'refund';--> statement-breakpoint
ALTER TABLE "personal_entries" ADD CONSTRAINT "personal_entries_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "personal_entries" ADD CONSTRAINT "personal_entries_original_fk" FOREIGN KEY ("original_entry_id") REFERENCES "personal_entries"("id");