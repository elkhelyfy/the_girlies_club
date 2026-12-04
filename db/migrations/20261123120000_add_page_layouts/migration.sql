-- The page builder: one JSON document per page (overrides, order, owner-added sections, theme).
CREATE TABLE IF NOT EXISTS "page_layouts" (
  "page" text PRIMARY KEY,
  "data" text NOT NULL,
  "updated_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);
