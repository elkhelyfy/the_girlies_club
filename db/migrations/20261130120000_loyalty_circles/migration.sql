-- Loyalty moves from petals (points) to circles.
--  * One circle per workshop the team checks a member in at (scanning the
--    booking's barcode, or marking the booking "Came").
--  * The team decides what each number of circles earns (loyalty_milestones),
--    and hands the rewards over at the studio (loyalty_redemptions).
--  * Admins manage every account: they can suspend one and add bonus circles.

ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "checked_in_at" text;
--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "checked_in_by" integer REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
UPDATE "reservations" SET "checked_in_at" = "updated_at" WHERE "status" = 'attended' AND "checked_in_at" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reservations_user" ON "reservations" ("user_id", "status");
--> statement-breakpoint

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "bonus_circles" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "active" integer NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN IF EXISTS "fidelity_points";
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "loyalty_milestones" (
  "id" serial PRIMARY KEY,
  "circles" integer NOT NULL,
  "title" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "emoji" text NOT NULL DEFAULT '🎀',
  "repeats" integer NOT NULL DEFAULT 0,
  "active" integer NOT NULL DEFAULT 1,
  "created_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "loyalty_redemptions" (
  "id" serial PRIMARY KEY,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "milestone_id" integer REFERENCES "loyalty_milestones"("id") ON DELETE SET NULL,
  "title" text NOT NULL,
  "circles" integer NOT NULL,
  "round" integer NOT NULL DEFAULT 1,
  "given_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "loyalty_redemptions_once" ON "loyalty_redemptions" ("user_id", "milestone_id", "round");
--> statement-breakpoint

INSERT INTO "loyalty_milestones" ("circles", "title", "description", "emoji", "repeats")
SELECT * FROM (VALUES
  (3, 'Coffee & homemade pastry', 'A latte and a fresh pastry at your next workshop.', '☕', 0),
  (6, 'Take-home craft kit', 'A mini kit of yarn or acrylic paints to keep making at home.', '🧶', 0),
  (10, 'A free workshop', 'One free seat at the workshop of your choice, for you or a friend. Earned again every 10 circles.', '✨', 1)
) AS seed(circles, title, description, emoji, repeats)
WHERE NOT EXISTS (SELECT 1 FROM "loyalty_milestones");
--> statement-breakpoint

DROP TABLE IF EXISTS "fidelity_claims";
--> statement-breakpoint
DROP TABLE IF EXISTS "fidelity_rewards";
