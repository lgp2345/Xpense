CREATE TABLE "receipt_number_counters" (
	"organization_id" uuid,
	"year" integer,
	"last_value" bigint NOT NULL,
	CONSTRAINT "receipt_number_counters_pkey" PRIMARY KEY("organization_id","year")
);
--> statement-breakpoint
ALTER TABLE "rental_cash_entries" ADD COLUMN "receipt_number" text;--> statement-breakpoint
ALTER TABLE "rental_cash_entries" ADD CONSTRAINT "rental_cash_receipt_number_unique" UNIQUE("organization_id","receipt_number");--> statement-breakpoint
ALTER TABLE "receipt_number_counters" ADD CONSTRAINT "receipt_number_counters_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
-- 旧流水按收款日期、登记时间和主键稳定排序。撤销记录仍占用原编号。
WITH numbered AS (
 SELECT id, EXTRACT(YEAR FROM occurred_on)::integer AS y,
 row_number() OVER (PARTITION BY organization_id, EXTRACT(YEAR FROM occurred_on)
 ORDER BY occurred_on, created_at, id) AS n
 FROM rental_cash_entries WHERE kind = 'receipt'
)
UPDATE rental_cash_entries AS c
SET receipt_number = 'RC-' || numbered.y || '-' || lpad(numbered.n::text, greatest(6,length(numbered.n::text)), '0')
FROM numbered WHERE c.id = numbered.id;
--> statement-breakpoint
INSERT INTO receipt_number_counters (organization_id, year, last_value)
SELECT organization_id, EXTRACT(YEAR FROM occurred_on)::integer, count(*)
FROM rental_cash_entries WHERE kind = 'receipt'
GROUP BY organization_id, EXTRACT(YEAR FROM occurred_on);
--> statement-breakpoint
-- 所有登记入口共用此触发器。计数器更新与流水插入同事务，按组织和年份锁定计数行。
CREATE FUNCTION assign_rental_receipt_number() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  y integer := EXTRACT(YEAR FROM NEW.occurred_on);
  n bigint;
BEGIN
  INSERT INTO receipt_number_counters (organization_id, year, last_value)
  VALUES (NEW.organization_id, y, 1)
  ON CONFLICT (organization_id, year) DO UPDATE
  SET last_value = receipt_number_counters.last_value + 1
  RETURNING last_value INTO n;
  NEW.receipt_number := 'RC-' || y || '-' || lpad(n::text, greatest(6,length(n::text)), '0');
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER rental_receipt_number BEFORE INSERT ON rental_cash_entries
FOR EACH ROW WHEN (NEW.kind = 'receipt') EXECUTE FUNCTION assign_rental_receipt_number();
--> statement-breakpoint
ALTER TABLE "rental_cash_entries" ADD CONSTRAINT "rental_cash_receipt_number_check" CHECK (("kind" = 'receipt') = ("receipt_number" IS NOT NULL));
