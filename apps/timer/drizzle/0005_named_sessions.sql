ALTER TABLE "solve" ADD COLUMN "imported_from" text;--> statement-breakpoint
ALTER TABLE "timer_session" ADD COLUMN "kind" text DEFAULT 'temporary' NOT NULL;