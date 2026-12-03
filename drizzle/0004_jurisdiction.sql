-- Country engine, expand step (expand-then-contract). Adds country / jurisdiction / currency to companies
-- (every existing company becomes India, which is what it already is) and currency-neutral copies of the
-- *_inr amounts. Nothing is renamed or dropped. A trigger keeps each new column equal to its *_inr column
-- on every insert and update, so old code keeps working and readers can move over one at a time.
-- (drizzle-kit also wanted to create the access tables; those are made at runtime by src/db/access-ddl.ts,
-- so only this migration's own columns are here.)
ALTER TABLE "firms" ADD COLUMN IF NOT EXISTS "country" text DEFAULT 'IN' NOT NULL;--> statement-breakpoint
ALTER TABLE "startups" ADD COLUMN IF NOT EXISTS "country" text DEFAULT 'IN' NOT NULL;--> statement-breakpoint
ALTER TABLE "startups" ADD COLUMN IF NOT EXISTS "jurisdiction" text DEFAULT 'in' NOT NULL;--> statement-breakpoint
ALTER TABLE "startups" ADD COLUMN IF NOT EXISTS "currency" text DEFAULT 'INR' NOT NULL;--> statement-breakpoint
ALTER TABLE "startups" ADD COLUMN IF NOT EXISTS "entity_type" text;--> statement-breakpoint
ALTER TABLE "startups" ADD COLUMN IF NOT EXISTS "face_value" double precision;--> statement-breakpoint
ALTER TABLE "startups" ADD COLUMN IF NOT EXISTS "latest_valuation" double precision;--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN IF NOT EXISTS "invested_amount" double precision;--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN IF NOT EXISTS "strike_price" double precision;--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN IF NOT EXISTS "cap_amount" double precision;--> statement-breakpoint
ALTER TABLE "instruments" ADD COLUMN IF NOT EXISTS "paid_to_date" double precision;--> statement-breakpoint
ALTER TABLE "securities_events" ADD COLUMN IF NOT EXISTS "amount" double precision;--> statement-breakpoint
UPDATE "startups" SET "face_value" = "face_value_inr", "latest_valuation" = "latest_valuation_inr";--> statement-breakpoint
UPDATE "instruments" SET "invested_amount" = "invested_inr", "strike_price" = "strike_inr", "cap_amount" = "cap_inr", "paid_to_date" = "paid_to_date_inr";--> statement-breakpoint
UPDATE "securities_events" SET "amount" = "amount_inr";--> statement-breakpoint
CREATE OR REPLACE FUNCTION "sync_startup_amounts"() RETURNS trigger AS $$
BEGIN
  NEW."face_value" := NEW."face_value_inr";
  NEW."latest_valuation" := NEW."latest_valuation_inr";
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "sync_instrument_amounts"() RETURNS trigger AS $$
BEGIN
  NEW."invested_amount" := NEW."invested_inr";
  NEW."strike_price" := NEW."strike_inr";
  NEW."cap_amount" := NEW."cap_inr";
  NEW."paid_to_date" := NEW."paid_to_date_inr";
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "sync_event_amounts"() RETURNS trigger AS $$
BEGIN
  NEW."amount" := NEW."amount_inr";
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
DROP TRIGGER IF EXISTS "startups_sync_amounts" ON "startups";--> statement-breakpoint
CREATE TRIGGER "startups_sync_amounts" BEFORE INSERT OR UPDATE ON "startups" FOR EACH ROW EXECUTE FUNCTION "sync_startup_amounts"();--> statement-breakpoint
DROP TRIGGER IF EXISTS "instruments_sync_amounts" ON "instruments";--> statement-breakpoint
CREATE TRIGGER "instruments_sync_amounts" BEFORE INSERT OR UPDATE ON "instruments" FOR EACH ROW EXECUTE FUNCTION "sync_instrument_amounts"();--> statement-breakpoint
DROP TRIGGER IF EXISTS "securities_events_sync_amounts" ON "securities_events";--> statement-breakpoint
CREATE TRIGGER "securities_events_sync_amounts" BEFORE INSERT OR UPDATE ON "securities_events" FOR EACH ROW EXECUTE FUNCTION "sync_event_amounts"();--> statement-breakpoint
ALTER TABLE "startups" ADD CONSTRAINT "startups_country_iso" CHECK ("country" ~ '^[A-Z]{2}$');--> statement-breakpoint
ALTER TABLE "startups" ADD CONSTRAINT "startups_currency_iso" CHECK ("currency" ~ '^[A-Z]{3}$');
