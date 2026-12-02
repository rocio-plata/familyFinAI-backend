CREATE TYPE "public"."notification_type" AS ENUM('INVITATION_ACCEPTED', 'INVITATION_DECLINED');--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"recipient_user_id" uuid NOT NULL,
	"type" "notification_type" NOT NULL,
	"family_id" uuid NOT NULL,
	"invitation_id" uuid NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"read_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "created_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- las invitaciones existentes vencen 7 días después de crearse
UPDATE "invitations" SET "created_at" = "expires_at" - interval '7 days';
