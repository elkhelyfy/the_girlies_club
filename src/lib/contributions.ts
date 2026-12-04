/**
 * What members give back after a workshop: a photo of what they made (for the
 * wall) and a few words about the session (for the reviews). Both wait for the
 * studio team to approve them before they go public.
 */
import { all, exec, get } from "./db";
import { todayISO } from "./content";

export type AttendedWorkshop = {
  reservation_id: number;
  code: string;
  event_id: number;
  event_name: string;
  craft: string;
  date: string;
  workshop_title: string | null;
  image: string | null;
  alt: string;
  photo_status: "none" | "pending" | "published";
  review_status: "none" | "pending" | "published";
};

/** The workshops she came to (checked in, or confirmed and already past). */
export function attendedWorkshops(userId: number): Promise<AttendedWorkshop[]> {
  return all<AttendedWorkshop>(
    `SELECT r.id AS reservation_id, r.code, e.id AS event_id, e.name AS event_name, e.craft, e.date,
       w.title AS workshop_title, e.image, e.alt,
       CASE WHEN EXISTS (SELECT 1 FROM wall_posts p WHERE p.user_id = r.user_id AND p.event_id = e.id AND p.published = 1) THEN 'published'
            WHEN EXISTS (SELECT 1 FROM wall_posts p WHERE p.user_id = r.user_id AND p.event_id = e.id) THEN 'pending'
            ELSE 'none' END AS photo_status,
       CASE WHEN EXISTS (SELECT 1 FROM testimonials t WHERE t.user_id = r.user_id AND t.event_id = e.id AND t.published = 1) THEN 'published'
            WHEN EXISTS (SELECT 1 FROM testimonials t WHERE t.user_id = r.user_id AND t.event_id = e.id) THEN 'pending'
            ELSE 'none' END AS review_status
     FROM reservations r JOIN events e ON e.id = r.event_id LEFT JOIN workshops w ON w.id = e.workshop_id
     WHERE r.user_id = ? AND (r.status = 'attended' OR (r.status = 'confirmed' AND e.date < ?))
     ORDER BY e.date DESC`,
    [userId, todayISO()],
  );
}

async function cameTo(userId: number, eventId: number) {
  const row = await get<{ name: string; craft: string; date: string }>(
    `SELECT e.name, e.craft, e.date FROM reservations r JOIN events e ON e.id = r.event_id
     WHERE r.user_id = ? AND e.id = ? AND (r.status = 'attended' OR (r.status = 'confirmed' AND e.date < ?)) LIMIT 1`,
    [userId, eventId, todayISO()],
  );
  return row;
}

const monthShort = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

export async function submitMake(
  userId: number,
  input: { event_id: number; image: string; title: string; instagram: string; alt: string },
): Promise<{ error?: string }> {
  const ev = await cameTo(userId, input.event_id);
  if (!ev) return { error: "You can share photos from workshops you came to." };
  const pending = await get<{ n: number }>("SELECT COUNT(*)::int AS n FROM wall_posts WHERE user_id = ? AND published = 0", [userId]);
  if ((pending?.n ?? 0) >= 6) return { error: "You have a few photos waiting already. We'll look at them first." };
  await exec(
    `INSERT INTO wall_posts (image, alt, instagram, title, craft, featured, tall, published, user_id, event_id)
     VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
    [
      input.image,
      input.alt || `${input.title || ev.name}, made at The Girlies Club`,
      input.instagram,
      input.title || `${ev.name}, ${monthShort(ev.date)}`,
      ev.craft,
      userId,
      input.event_id,
    ],
  );
  return {};
}

export async function submitReview(
  userId: number,
  input: { event_id: number; quote: string; name: string },
): Promise<{ error?: string }> {
  const ev = await cameTo(userId, input.event_id);
  if (!ev) return { error: "You can review workshops you came to." };
  const exists = await get<{ id: number }>("SELECT id FROM testimonials WHERE user_id = ? AND event_id = ?", [userId, input.event_id]);
  if (exists) return { error: "You already reviewed this workshop. Thank you!" };
  await exec(
    `INSERT INTO testimonials (quote, name, role, avatar, tone, position, published, user_id, event_id)
     VALUES (?, ?, ?, NULL, 'blush', 100, 0, ?, ?)`,
    [input.quote, input.name, `${ev.name}, ${monthShort(ev.date)}`, userId, input.event_id],
  );
  return {};
}

export type MyMake = { event_id: number | null; id: number; image: string; alt: string; title: string; published: number; created_at: string };

export const myMakes = (userId: number) =>
  all<MyMake>("SELECT id, event_id, image, alt, title, published, created_at FROM wall_posts WHERE user_id = ? ORDER BY created_at DESC", [userId]);

/** Member photos and reviews waiting for the studio's OK. */
export async function pendingContributions() {
  const row = await get<{ photos: number; reviews: number }>(
    `SELECT (SELECT COUNT(*)::int FROM wall_posts WHERE user_id IS NOT NULL AND published = 0) AS photos,
            (SELECT COUNT(*)::int FROM testimonials WHERE user_id IS NOT NULL AND published = 0) AS reviews`,
  );
  return row ?? { photos: 0, reviews: 0 };
}
