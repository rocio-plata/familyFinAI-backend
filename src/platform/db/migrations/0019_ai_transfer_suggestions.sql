CREATE TYPE "public"."suggestion_transfer_issue" AS ENUM('AMBIGUOUS_FAMILY', 'OTHER_CURRENCY');--> statement-breakpoint
ALTER TABLE "suggestions" ADD COLUMN "is_transfer" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "suggestions" ADD COLUMN "counterpart_family_id" uuid;--> statement-breakpoint
ALTER TABLE "suggestions" ADD COLUMN "transfer_issue" "suggestion_transfer_issue";