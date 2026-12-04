/**
 * Workshop formats: what the studio teaches. A dated session (event) is made
 * from a format, which fills in its name, craft, price, length and photo.
 */
import { all, exec, get } from "./db";

export type Workshop = {
  id: number;
  slug: string;
  title: string;
  craft: string;
  level: string;
  duration_min: number;
  price: number;
  capacity: number;
  summary: string;
  includes: string;
  takeaway: string;
  image: string | null;
  alt: string;
  active: number;
  position: number;
  created_at: string;
  /* computed */
  upcoming_count?: number;
  sessions_count?: number;
  booked_upcoming?: number;
};

export type WorkshopInput = Omit<Workshop, "id" | "created_at" | "upcoming_count" | "sessions_count" | "booked_upcoming">;

/** "What's on the table", one item per line. */
export const includesList = (w: Pick<Workshop, "includes">) =>
  w.includes
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

export const slugify = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "workshop";

export function workshops(opts: { includeInactive?: boolean } = {}): Promise<Workshop[]> {
  return all<Workshop>(
    `SELECT w.*,
       (SELECT COUNT(*)::int FROM events e WHERE e.workshop_id = w.id) AS sessions_count,
       (SELECT COUNT(*)::int FROM events e WHERE e.workshop_id = w.id AND e.status IN ('open','closed')
          AND e.date >= to_char(now() at time zone 'Africa/Casablanca', 'YYYY-MM-DD')) AS upcoming_count,
       (SELECT COALESCE(SUM(r.seats), 0)::int FROM reservations r JOIN events e ON e.id = r.event_id
          WHERE e.workshop_id = w.id AND r.status IN ('pending','confirmed','attended')
          AND e.date >= to_char(now() at time zone 'Africa/Casablanca', 'YYYY-MM-DD')) AS booked_upcoming
     FROM workshops w ${opts.includeInactive ? "" : "WHERE w.active = 1"}
     ORDER BY w.position, w.id`,
  );
}

export const getWorkshop = (id: number) => get<Workshop>("SELECT * FROM workshops WHERE id = ?", [id]);

export async function saveWorkshop(id: number | null, w: WorkshopInput): Promise<number> {
  const values = [
    w.slug, w.title, w.craft, w.level, w.duration_min, w.price, w.capacity, w.summary, w.includes, w.takeaway,
    w.image, w.alt, w.active, w.position,
  ];
  // Slugs stay unique: add -2, -3… when a title is reused.
  let slug = w.slug;
  for (let n = 2; ; n++) {
    const clash = await get<{ id: number }>("SELECT id FROM workshops WHERE slug = ? AND id <> ?", [slug, id ?? 0]);
    if (!clash) break;
    slug = `${w.slug}-${n}`;
  }
  values[0] = slug;
  if (id) {
    await exec(
      `UPDATE workshops SET slug=?, title=?, craft=?, level=?, duration_min=?, price=?, capacity=?, summary=?, includes=?,
        takeaway=?, image=?, alt=?, active=?, position=? WHERE id=?`,
      [...values, id],
    );
    return id;
  }
  const row = await get<{ id: number }>(
    `INSERT INTO workshops (slug, title, craft, level, duration_min, price, capacity, summary, includes, takeaway, image, alt,
      active, position) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
    values,
  );
  return row!.id;
}

/** Sessions keep their own copy of the details; they just lose the link. */
export const deleteWorkshop = (id: number) => exec("DELETE FROM workshops WHERE id = ?", [id]);

/* --- types inside a workshop ------------------------------------------------ */

/**
 * A workshop can offer several types, each with its own price: a Sunday
 * atelier with Crochet and Painting, say. Each guest picks one or several, and
 * pays the sum of what she picked. A workshop with no types is priced per seat.
 */
export type WorkshopOption = { id: number; workshop_id: number; name: string; price: number; position: number };

export const workshopOptions = (workshopId: number) =>
  all<WorkshopOption>("SELECT * FROM workshop_options WHERE workshop_id = ? ORDER BY position, id", [workshopId]);

/** Types for many workshops at once, keyed by workshop id. */
export async function optionsByWorkshop(): Promise<Map<number, WorkshopOption[]>> {
  const rows = await all<WorkshopOption>("SELECT * FROM workshop_options ORDER BY workshop_id, position, id");
  const map = new Map<number, WorkshopOption[]>();
  for (const r of rows) map.set(r.workshop_id, [...(map.get(r.workshop_id) ?? []), r]);
  return map;
}

/** The types a session offers: the ones of the workshop it was planned from. */
export const eventOptions = async (event: { workshop_id: number | null }) =>
  event.workshop_id ? workshopOptions(event.workshop_id) : [];

/**
 * Replaces a workshop's types with the list from the form. Rows keep their id
 * when they had one, so bookings already made still point at the right type.
 */
export async function setWorkshopOptions(workshopId: number, rows: { id: number | null; name: string; price: number }[]) {
  const keep = rows.filter((r) => r.id).map((r) => r.id as number);
  const current = await workshopOptions(workshopId);
  for (const old of current) {
    if (!keep.includes(old.id)) await exec("DELETE FROM workshop_options WHERE id = ?", [old.id]);
  }
  let position = 0;
  for (const r of rows) {
    position += 1;
    if (r.id && current.some((c) => c.id === r.id)) {
      await exec("UPDATE workshop_options SET name = ?, price = ?, position = ? WHERE id = ?", [r.name, r.price, position, r.id]);
    } else {
      await exec("INSERT INTO workshop_options (workshop_id, name, price, position) VALUES (?, ?, ?, ?)", [workshopId, r.name, r.price, position]);
    }
  }
}

/** "from 200 DH" style: the cheapest way in. */
export const fromPrice = (w: Pick<Workshop, "price">, options: Pick<WorkshopOption, "price">[]) =>
  options.length ? Math.min(...options.map((o) => o.price)) : w.price;
