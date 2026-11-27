ALTER TABLE "workspace_users" ADD COLUMN "auth_provider" text DEFAULT 'password' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_users" ADD COLUMN "google_sub" text;--> statement-breakpoint
ALTER TABLE "workspace_users" ADD COLUMN "avatar_url" text;--> statement-breakpoint
ALTER TABLE "workspace_users" ADD COLUMN "firm_name" text DEFAULT 'Mehta & Kulkarni CA/CS Associates (Synthetic Demo)' NOT NULL;