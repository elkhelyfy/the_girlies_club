-- One account system: admins are users with role = 'admin' (everyone else is a 'member').
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "role" text NOT NULL DEFAULT 'member';
