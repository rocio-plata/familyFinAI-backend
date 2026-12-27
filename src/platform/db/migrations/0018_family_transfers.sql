CREATE TABLE "transfers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_family_id" uuid NOT NULL,
	"destination_family_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"separated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "financial_items" ADD COLUMN "transfer_id" uuid;--> statement-breakpoint
CREATE INDEX "transfers_source_family_id_idx" ON "transfers" USING btree ("source_family_id");--> statement-breakpoint
CREATE INDEX "transfers_destination_family_id_idx" ON "transfers" USING btree ("destination_family_id");--> statement-breakpoint
ALTER TABLE "financial_items" ADD CONSTRAINT "financial_items_transfer_id_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "public"."transfers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "financial_items_transfer_type_unique" ON "financial_items" USING btree ("transfer_id","type");