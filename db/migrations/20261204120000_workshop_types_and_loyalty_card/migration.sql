-- Workshop types, group bookings and a loyalty card the owner designs.
--
--   workshop_options            the types inside one workshop, each with its own
--                               price (e.g. "Sunday atelier": Crochet 300 DH,
--                               Painting 250 DH). A guest picks one or several.
--   reservation_guests          everyone on one booking: the person who booked
--                               and the friends she brings.
--   reservation_guest_options   which types each guest picked, with the price
--                               at the time of booking.
--   reservations.total          what the whole booking costs (NULL = seats × price).
--   reservations.discount       taken off the total, e.g. a free workshop reward.
--   loyalty_milestones.kind     gift (handed over at the studio) or free_booking
--                               (one free seat, used when booking online).
--   loyalty_redemptions.reservation_id  the booking a free seat was used on.
--   settings loyalty_card_size / loyalty_counts   the card's circles and what
--                               fills one (every booking or every check-in).

CREATE TABLE IF NOT EXISTS "workshop_options" (
  "id" serial PRIMARY KEY,
  "workshop_id" integer NOT NULL REFERENCES "workshops"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "price" integer NOT NULL DEFAULT 0,
  "position" integer NOT NULL DEFAULT 0,
  "created_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workshop_options_workshop" ON "workshop_options" ("workshop_id", "position");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "reservation_guests" (
  "id" serial PRIMARY KEY,
  "reservation_id" integer NOT NULL REFERENCES "reservations"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "position" integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reservation_guests_reservation" ON "reservation_guests" ("reservation_id", "position");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "reservation_guest_options" (
  "id" serial PRIMARY KEY,
  "guest_id" integer NOT NULL REFERENCES "reservation_guests"("id") ON DELETE CASCADE,
  "option_id" integer REFERENCES "workshop_options"("id") ON DELETE SET NULL,
  "name" text NOT NULL,
  "price" integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reservation_guest_options_guest" ON "reservation_guest_options" ("guest_id");
--> statement-breakpoint

ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "total" integer;
--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "discount" integer NOT NULL DEFAULT 0;
--> statement-breakpoint

ALTER TABLE "loyalty_milestones" ADD COLUMN IF NOT EXISTS "kind" text NOT NULL DEFAULT 'gift';
--> statement-breakpoint
ALTER TABLE "loyalty_redemptions" ADD COLUMN IF NOT EXISTS "reservation_id" integer REFERENCES "reservations"("id") ON DELETE SET NULL;
--> statement-breakpoint

-- The seeded "free workshop" reward becomes a real free seat at booking.
UPDATE "loyalty_milestones" SET "kind" = 'free_booking' WHERE "title" ILIKE '%free workshop%';
--> statement-breakpoint

INSERT INTO "settings" ("key", "value") VALUES ('loyalty_card_size', '10'), ('loyalty_counts', 'booking')
ON CONFLICT ("key") DO NOTHING;
