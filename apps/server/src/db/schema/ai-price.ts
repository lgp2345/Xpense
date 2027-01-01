import { jsonb, snakeCase, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import type { PriceInput } from "../../modules/ai-billing/price.rules.js";
export const aiPrices = snakeCase.table(
  "ai_prices",
  {
    id: uuid().primaryKey().defaultRandom(),
    provider: text().notNull(),
    model: text().notNull(),
    effectiveAt: timestamp({ withTimezone: true }).notNull(),
    terms: jsonb().$type<PriceInput>().notNull(),
    actorId: uuid().notNull(),
  },
  (t) => [unique("ai_price_version").on(t.provider, t.model, t.effectiveAt)],
);
