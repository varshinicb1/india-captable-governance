CREATE TABLE "import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"startup_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"format" text NOT NULL,
	"mode" text NOT NULL,
	"rows_imported" integer DEFAULT 0 NOT NULL,
	"actor" text NOT NULL,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "securities_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"startup_id" uuid NOT NULL,
	"instrument_id" uuid,
	"event_type" text NOT NULL,
	"event_date" text NOT NULL,
	"kind" text NOT NULL,
	"series" text NOT NULL,
	"holder" text NOT NULL,
	"counterparty" text,
	"quantity" double precision DEFAULT 0 NOT NULL,
	"price_per_unit" double precision DEFAULT 0 NOT NULL,
	"amount_inr" double precision DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"batch_id" uuid,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stakeholders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"startup_id" uuid NOT NULL,
	"name" text NOT NULL,
	"holder_type" text DEFAULT 'investor' NOT NULL,
	"category" text DEFAULT 'individual' NOT NULL,
	"email" text,
	"pan" text,
	"address" text,
	"nationality" text,
	"resident_status" text DEFAULT 'unknown' NOT NULL,
	"father_or_spouse_name" text,
	"occupation" text,
	"folio" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_startup_id_startups_id_fk" FOREIGN KEY ("startup_id") REFERENCES "public"."startups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "securities_events" ADD CONSTRAINT "securities_events_startup_id_startups_id_fk" FOREIGN KEY ("startup_id") REFERENCES "public"."startups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "securities_events" ADD CONSTRAINT "securities_events_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "public"."instruments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stakeholders" ADD CONSTRAINT "stakeholders_startup_id_startups_id_fk" FOREIGN KEY ("startup_id") REFERENCES "public"."startups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "securities_events_startup_idx" ON "securities_events" USING btree ("startup_id","event_date");--> statement-breakpoint
CREATE UNIQUE INDEX "stakeholders_startup_name_idx" ON "stakeholders" USING btree ("startup_id","name");