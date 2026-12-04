-- The studio model: the database now follows how the workshop actually runs.
--
--   workshops          the formats the studio teaches (glass painting, crochet
--                      market bag…). Dated sessions (events) are made from them.
--   private_requests   "On se déplace": birthdays, EVJF, team days, from first
--                      message to quote, deposit and the private session itself.
--   passes             the Girlies Pass: wait list, then two workshops a month.
--   gift_cards         "Offer a workshop": a seat or an amount, redeemed on a booking.
--   supplies           everything on the table (glasses, yarn, paints) with
--   workshop_supplies  how much one seat uses, and
--   stock_moves        a history of restocks and what each session used.
--   wall / reviews     members share photos of their makes and review a
--                      workshop they came to; the team approves before publishing.
--   roles              member · manager (studio team) · admin (owner).

-- 1. Workshop formats ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS "workshops" (
  "id" serial PRIMARY KEY,
  "slug" text NOT NULL UNIQUE,
  "title" text NOT NULL,
  "craft" text NOT NULL,
  "level" text NOT NULL DEFAULT 'All levels',
  "duration_min" integer NOT NULL DEFAULT 120,
  "price" integer NOT NULL DEFAULT 250,
  "capacity" integer NOT NULL DEFAULT 10,
  "summary" text NOT NULL DEFAULT '',
  "includes" text NOT NULL DEFAULT '',
  "takeaway" text NOT NULL DEFAULT '',
  "image" text,
  "alt" text NOT NULL DEFAULT '',
  "active" integer NOT NULL DEFAULT 1,
  "position" integer NOT NULL DEFAULT 0,
  "created_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint

ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "workshop_id" integer REFERENCES "workshops"("id") ON DELETE SET NULL;
--> statement-breakpoint
-- public: on the calendar · private: a session made for one group, never listed
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "visibility" text NOT NULL DEFAULT 'public';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "events_workshop" ON "events" ("workshop_id");
--> statement-breakpoint

-- 2. Private events -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS "private_requests" (
  "id" serial PRIMARY KEY,
  "code" text NOT NULL UNIQUE,
  "user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "name" text NOT NULL,
  "phone" text NOT NULL DEFAULT '',
  "email" text NOT NULL DEFAULT '',
  "instagram" text NOT NULL DEFAULT '',
  "occasion" text NOT NULL DEFAULT 'Birthday',
  "preferred_date" text,
  "guests" integer NOT NULL DEFAULT 6,
  "workshop_id" integer REFERENCES "workshops"("id") ON DELETE SET NULL,
  "venue" text NOT NULL DEFAULT 'home',
  "area" text NOT NULL DEFAULT '',
  "message" text NOT NULL DEFAULT '',
  -- new · contacted · quoted · booked · done · declined
  "status" text NOT NULL DEFAULT 'new',
  "quote" integer,
  "deposit" integer NOT NULL DEFAULT 0,
  "event_id" integer REFERENCES "events"("id") ON DELETE SET NULL,
  "admin_notes" text NOT NULL DEFAULT '',
  "created_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "private_requests_status" ON "private_requests" ("status", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "private_requests_user" ON "private_requests" ("user_id");
--> statement-breakpoint

-- 3. The Girlies Pass ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS "passes" (
  "id" serial PRIMARY KEY,
  "user_id" integer NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
  -- waitlist · active · paused · ended
  "status" text NOT NULL DEFAULT 'waitlist',
  "sessions_per_month" integer NOT NULL DEFAULT 2,
  "price" integer NOT NULL DEFAULT 500,
  "started_on" text,
  "renews_on" text,
  "notes" text NOT NULL DEFAULT '',
  "created_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint

-- 4. Gift cards ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "gift_cards" (
  "id" serial PRIMARY KEY,
  "code" text NOT NULL UNIQUE,
  -- seat: one workshop seat · amount: a value in DH
  "kind" text NOT NULL DEFAULT 'seat',
  "value" integer NOT NULL DEFAULT 1,
  "buyer_name" text NOT NULL DEFAULT '',
  "buyer_contact" text NOT NULL DEFAULT '',
  "recipient_name" text NOT NULL DEFAULT '',
  "message" text NOT NULL DEFAULT '',
  -- active · redeemed · cancelled
  "status" text NOT NULL DEFAULT 'active',
  "paid" integer NOT NULL DEFAULT 0,
  "expires_on" text,
  "redeemed_at" text,
  "reservation_id" integer REFERENCES "reservations"("id") ON DELETE SET NULL,
  "created_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "notes" text NOT NULL DEFAULT '',
  "created_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint

-- Bookings can be paid with the Pass or a gift card.
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "pass_id" integer REFERENCES "passes"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "gift_card_id" integer REFERENCES "gift_cards"("id") ON DELETE SET NULL;
--> statement-breakpoint

-- 5. Supplies -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "supplies" (
  "id" serial PRIMARY KEY,
  "name" text NOT NULL,
  "craft" text NOT NULL DEFAULT '',
  "unit" text NOT NULL DEFAULT 'piece',
  "in_stock" real NOT NULL DEFAULT 0,
  "reorder_at" real NOT NULL DEFAULT 0,
  "cost" integer NOT NULL DEFAULT 0,
  "supplier" text NOT NULL DEFAULT '',
  "notes" text NOT NULL DEFAULT '',
  "active" integer NOT NULL DEFAULT 1,
  "created_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workshop_supplies" (
  "workshop_id" integer NOT NULL REFERENCES "workshops"("id") ON DELETE CASCADE,
  "supply_id" integer NOT NULL REFERENCES "supplies"("id") ON DELETE CASCADE,
  "per_seat" real NOT NULL DEFAULT 1,
  PRIMARY KEY ("workshop_id", "supply_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stock_moves" (
  "id" serial PRIMARY KEY,
  "supply_id" integer NOT NULL REFERENCES "supplies"("id") ON DELETE CASCADE,
  "change" real NOT NULL,
  -- restock · used · adjust
  "reason" text NOT NULL DEFAULT 'adjust',
  "event_id" integer REFERENCES "events"("id") ON DELETE SET NULL,
  "note" text NOT NULL DEFAULT '',
  "by_user" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_moves_supply" ON "stock_moves" ("supply_id", "created_at");
--> statement-breakpoint
-- A session's materials are taken out of stock once.
CREATE UNIQUE INDEX IF NOT EXISTS "stock_moves_event_once" ON "stock_moves" ("supply_id", "event_id") WHERE "reason" = 'used';
--> statement-breakpoint

-- 6. Members' makes and reviews -----------------------------------------------
ALTER TABLE "wall_posts" ADD COLUMN IF NOT EXISTS "user_id" integer REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "wall_posts" ADD COLUMN IF NOT EXISTS "event_id" integer REFERENCES "events"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "testimonials" ADD COLUMN IF NOT EXISTS "user_id" integer REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "testimonials" ADD COLUMN IF NOT EXISTS "event_id" integer REFERENCES "events"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "testimonials" ADD COLUMN IF NOT EXISTS "created_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS');
--> statement-breakpoint
-- One review per member per workshop.
CREATE UNIQUE INDEX IF NOT EXISTS "testimonials_once" ON "testimonials" ("user_id", "event_id") WHERE "user_id" IS NOT NULL;
--> statement-breakpoint

-- 7. Roles --------------------------------------------------------------------
UPDATE "users" SET "role" = 'member' WHERE "role" NOT IN ('member', 'manager', 'admin');
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("role" IN ('member', 'manager', 'admin'));
--> statement-breakpoint

-- 8. Starter workshop catalogue: the formats already shown on the site ---------
INSERT INTO "workshops" ("slug", "title", "craft", "level", "duration_min", "price", "capacity", "summary", "includes", "takeaway", "image", "alt", "position")
SELECT * FROM (VALUES
  ('glass-painting', 'Glass painting', 'Peinture', 'All levels', 120, 250, 10,
   'Daisies, bees, a whole meadow around a wine glass. You draw it on in enamel, we bake it so it survives the dishwasher.',
   E'Wine glass\nEnamel paints and brushes\nApron\nPause café',
   'A dishwasher-safe painted glass, yours the same week.',
   'asset:painted-glass', 'A wine glass hand-painted with pink and white daisies and a gold bee', 1),
  ('mirror-painting', 'Mirror painting', 'Peinture', 'All levels', 120, 280, 10,
   'A round mirror on a little easel and a palette of acrylics. Copy our tulip border or invent your own.',
   E'Round mirror and easel\nAcrylic paints and brushes\nApron\nPause café',
   'A framed mirror, dry and ready to hang by the door.',
   'asset:painted-mirror', 'Round mirror on a wooden easel painted with a border of pink tulips', 2),
  ('tote-painting', 'Tote bag painting', 'Peinture', 'All levels', 120, 250, 10,
   'Fabric paint on raw canvas: grapefruit, hibiscus, pomegranate, whatever is in season.',
   E'Canvas tote bag\nFabric paints and brushes\nApron\nPause café',
   'A heat-set tote that lives through the washing machine.',
   'asset:painted-tote', 'Canvas tote bag hand-painted with grapefruit, hibiscus and pomegranate', 3),
  ('crochet-market-bag', 'Crochet a market bag', 'Crochet', 'Beginner', 120, 300, 8,
   'From the very first loop to a full-size string bag in one sitting. No experience needed.',
   E'Cotton yarn\nCrochet hook to keep\nPattern card\nPause café',
   'A finished mesh market bag, nothing left half-done.',
   'asset:mesh-bag', 'Lime open-mesh crocheted market bag laid out on a grey knit jumper', 4),
  ('broderie-hoop', 'Broderie hoop', 'Broderie', 'Beginner', 150, 280, 8,
   'Stitch a little floral hoop: running stitch, French knots and lazy daisies, step by step.',
   E'Embroidery hoop and linen\nThreads and needles\nPrinted pattern\nPause café',
   'A framed embroidery hoop to hang or to gift.',
   NULL, 'An embroidery hoop with stitched flowers', 5)
) AS seed("slug", "title", "craft", "level", "duration_min", "price", "capacity", "summary", "includes", "takeaway", "image", "alt", "position")
WHERE NOT EXISTS (SELECT 1 FROM "workshops");
--> statement-breakpoint

-- Link existing sessions to their format where the craft leaves no doubt.
UPDATE "events" e SET "workshop_id" = w."id"
FROM "workshops" w
WHERE e."workshop_id" IS NULL AND (
  (w."slug" = 'crochet-market-bag' AND e."craft" = 'Crochet') OR
  (w."slug" = 'broderie-hoop' AND e."craft" = 'Broderie') OR
  (w."slug" = 'glass-painting' AND e."craft" = 'Peinture' AND e."name" ILIKE '%glass%') OR
  (w."slug" = 'mirror-painting' AND e."craft" = 'Peinture' AND e."name" ILIKE '%mirror%') OR
  (w."slug" = 'tote-painting' AND e."craft" = 'Peinture' AND e."name" ILIKE '%tote%')
);
--> statement-breakpoint

-- Starter supply list (stock starts at zero: the team counts what is on the shelf).
INSERT INTO "supplies" ("name", "craft", "unit")
SELECT * FROM (VALUES
  ('Wine glasses', 'Peinture', 'glass'),
  ('Glass enamel paint', 'Peinture', 'pot'),
  ('Round mirrors with easel', 'Peinture', 'mirror'),
  ('Acrylic paint', 'Peinture', 'tube'),
  ('Canvas tote bags', 'Peinture', 'bag'),
  ('Fabric paint', 'Peinture', 'pot'),
  ('Cotton yarn', 'Crochet', 'skein'),
  ('Crochet hooks 5 mm', 'Crochet', 'hook'),
  ('Embroidery hoops 15 cm', 'Broderie', 'hoop'),
  ('Embroidery thread', 'Broderie', 'skein'),
  ('Coffee & pastries', '', 'guest')
) AS seed("name", "craft", "unit")
WHERE NOT EXISTS (SELECT 1 FROM "supplies");
--> statement-breakpoint

-- What one seat uses, per format.
INSERT INTO "workshop_supplies" ("workshop_id", "supply_id", "per_seat")
SELECT w."id", s."id", m."per_seat"
FROM (VALUES
  ('glass-painting', 'Wine glasses', 1.0),
  ('glass-painting', 'Glass enamel paint', 0.5),
  ('glass-painting', 'Coffee & pastries', 1.0),
  ('mirror-painting', 'Round mirrors with easel', 1.0),
  ('mirror-painting', 'Acrylic paint', 1.0),
  ('mirror-painting', 'Coffee & pastries', 1.0),
  ('tote-painting', 'Canvas tote bags', 1.0),
  ('tote-painting', 'Fabric paint', 0.5),
  ('tote-painting', 'Coffee & pastries', 1.0),
  ('crochet-market-bag', 'Cotton yarn', 2.0),
  ('crochet-market-bag', 'Crochet hooks 5 mm', 1.0),
  ('crochet-market-bag', 'Coffee & pastries', 1.0),
  ('broderie-hoop', 'Embroidery hoops 15 cm', 1.0),
  ('broderie-hoop', 'Embroidery thread', 3.0),
  ('broderie-hoop', 'Coffee & pastries', 1.0)
) AS m("slug", "supply", "per_seat")
JOIN "workshops" w ON w."slug" = m."slug"
JOIN "supplies" s ON s."name" = m."supply"
ON CONFLICT DO NOTHING;
