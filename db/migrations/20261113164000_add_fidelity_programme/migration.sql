-- Add fidelity_points to users
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "fidelity_points" integer NOT NULL DEFAULT 50;

-- Fidelity rewards catalog
CREATE TABLE IF NOT EXISTS "fidelity_rewards" (
  "id" serial PRIMARY KEY,
  "title" text NOT NULL,
  "description" text NOT NULL,
  "cost_petals" integer NOT NULL,
  "category" text NOT NULL,
  "badge" text NOT NULL,
  "active" integer NOT NULL DEFAULT 1
);

-- Fidelity claims / redeemed rewards
CREATE TABLE IF NOT EXISTS "fidelity_claims" (
  "id" serial PRIMARY KEY,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "reward_id" integer NOT NULL REFERENCES "fidelity_rewards"("id") ON DELETE CASCADE,
  "reward_title" text NOT NULL,
  "cost_petals" integer NOT NULL,
  "code" text NOT NULL,
  "status" text NOT NULL DEFAULT 'active',
  "created_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

INSERT INTO "fidelity_rewards" ("id", "title", "description", "cost_petals", "category", "badge") VALUES
  (1, 'Pause Café & Pâtisserie Maison', 'Dégustez un latte artisanal et une pâtisserie fraîche lors de votre prochain atelier.', 150, 'treat', '☕ Pause Café'),
  (2, 'Kit Créatif Atelier à Emporter', 'Un mini kit de pelotes de laine ou godets de peinture acrylique pour créer chez vous.', 300, 'merch', '🧶 Kit DIY'),
  (3, 'Atelier Découverte 100% Offert', 'Une place offerte pour vous ou à offrir à une copine pour l''atelier de votre choix.', 600, 'free_pass', '✨ Atelier Offert')
ON CONFLICT ("id") DO NOTHING;
