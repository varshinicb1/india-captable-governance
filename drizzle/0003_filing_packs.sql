CREATE TABLE "filing_statuses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"startup_id" uuid NOT NULL,
	"pack_key" text NOT NULL,
	"form" text NOT NULL,
	"status" text DEFAULT 'to_prepare' NOT NULL,
	"srn" text,
	"filed_on" text,
	"reviewer" text,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "filing_statuses" ADD CONSTRAINT "filing_statuses_startup_id_startups_id_fk" FOREIGN KEY ("startup_id") REFERENCES "public"."startups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "filing_statuses_pack_idx" ON "filing_statuses" USING btree ("startup_id","pack_key");