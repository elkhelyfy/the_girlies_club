/**
 * The owner's numbers: money in, seats filled, what sells, who comes back.
 * Everything is computed from bookings, private events, passes and gift cards.
 */
import { all, get } from "./db";
import { todayISO } from "./content";

export type MonthRow = {
  month: string; // YYYY-MM
  sessions: number;
  seats: number;
  capacity: number;
  bookings_paid: number; // DH, seats × price on paid bookings
  private_paid: number; // DH, quotes of booked/done private events in that month
  gifts_sold: number; // DH, gift cards marked paid (amount cards) or seats × default price
  new_members: number;
};

/** The last `n` months, oldest first, including the current one. */
function lastMonths(n: number): string[] {
  const [y, m] = todayISO().split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const index = y * 12 + (m - 1) - (n - 1 - i);
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
  });
}

export async function monthly(n = 6, seatPrice = 250): Promise<MonthRow[]> {
  const months = lastMonths(n);
  const from = months[0];
  const sessions = await all<{ month: string; sessions: number; seats: number; capacity: number }>(
    `SELECT substr(e.date, 1, 7) AS month, COUNT(*)::int AS sessions,
       SUM(e.held_seats + COALESCE((SELECT SUM(r.seats) FROM reservations r WHERE r.event_id = e.id
         AND r.status IN ('pending','confirmed','attended')), 0))::int AS seats,
       SUM(e.capacity)::int AS capacity
     FROM events e WHERE e.visibility = 'public' AND e.status NOT IN ('draft','cancelled') AND substr(e.date, 1, 7) >= ?
     GROUP BY 1`,
    [from],
  );
  const paid = await all<{ month: string; total: number }>(
    `SELECT substr(e.date, 1, 7) AS month, SUM(COALESCE(r.total, r.seats * e.price) - r.discount)::int AS total
     FROM reservations r JOIN events e ON e.id = r.event_id
     WHERE r.payment = 'paid' AND e.visibility = 'public' AND substr(e.date, 1, 7) >= ? GROUP BY 1`,
    [from],
  );
  const priv = await all<{ month: string; total: number }>(
    `SELECT substr(COALESCE(e.date, p.preferred_date, p.created_at), 1, 7) AS month, SUM(COALESCE(p.quote, 0))::int AS total
     FROM private_requests p LEFT JOIN events e ON e.id = p.event_id
     WHERE p.status IN ('booked','done') AND substr(COALESCE(e.date, p.preferred_date, p.created_at), 1, 7) >= ? GROUP BY 1`,
    [from],
  );
  const gifts = await all<{ month: string; total: number }>(
    `SELECT substr(created_at, 1, 7) AS month,
       SUM(CASE WHEN kind = 'amount' THEN value ELSE value * ? END)::int AS total
     FROM gift_cards WHERE paid = 1 AND status <> 'cancelled' AND substr(created_at, 1, 7) >= ? GROUP BY 1`,
    [seatPrice, from],
  );
  const members = await all<{ month: string; n: number }>(
    `SELECT substr(created_at, 1, 7) AS month, COUNT(*)::int AS n FROM users WHERE role = 'member' AND substr(created_at, 1, 7) >= ? GROUP BY 1`,
    [from],
  );
  const by = <T extends { month: string }>(rows: T[]) => new Map(rows.map((r) => [r.month, r]));
  const S = by(sessions), P = by(paid), V = by(priv), G = by(gifts), M = by(members);
  return months.map((month) => ({
    month,
    sessions: S.get(month)?.sessions ?? 0,
    seats: S.get(month)?.seats ?? 0,
    capacity: S.get(month)?.capacity ?? 0,
    bookings_paid: P.get(month)?.total ?? 0,
    private_paid: V.get(month)?.total ?? 0,
    gifts_sold: G.get(month)?.total ?? 0,
    new_members: M.get(month)?.n ?? 0,
  }));
}

export type CraftRow = { craft: string; sessions: number; seats: number; capacity: number; revenue: number };

export const byCraft = () =>
  all<CraftRow>(
    `SELECT e.craft, COUNT(*)::int AS sessions,
       SUM(e.held_seats + COALESCE((SELECT SUM(r.seats) FROM reservations r WHERE r.event_id = e.id
         AND r.status IN ('pending','confirmed','attended')), 0))::int AS seats,
       SUM(e.capacity)::int AS capacity,
       COALESCE(SUM((SELECT SUM(COALESCE(r.total, r.seats * e.price) - r.discount) FROM reservations r WHERE r.event_id = e.id AND r.payment = 'paid')), 0)::int AS revenue
     FROM events e WHERE e.visibility = 'public' AND e.status NOT IN ('draft','cancelled')
     GROUP BY e.craft ORDER BY seats DESC`,
  );

export type WorkshopRow = { id: number | null; title: string; sessions: number; seats: number; capacity: number };

export const topWorkshops = () =>
  all<WorkshopRow>(
    `SELECT w.id, COALESCE(w.title, 'Not linked to a format') AS title, COUNT(*)::int AS sessions,
       SUM(e.held_seats + COALESCE((SELECT SUM(r.seats) FROM reservations r WHERE r.event_id = e.id
         AND r.status IN ('pending','confirmed','attended')), 0))::int AS seats,
       SUM(e.capacity)::int AS capacity
     FROM events e LEFT JOIN workshops w ON w.id = e.workshop_id
     WHERE e.visibility = 'public' AND e.status NOT IN ('draft','cancelled')
     GROUP BY w.id, w.title ORDER BY seats DESC LIMIT 8`,
  );

export async function loyaltyHealth() {
  const row = await get<{ attended: number; no_show: number; members: number; returning: number }>(
    `SELECT
       (SELECT COUNT(*)::int FROM reservations WHERE status = 'attended') AS attended,
       (SELECT COUNT(*)::int FROM reservations WHERE status = 'no_show') AS no_show,
       (SELECT COUNT(*)::int FROM users WHERE role = 'member') AS members,
       (SELECT COUNT(*)::int FROM (SELECT user_id FROM reservations WHERE status = 'attended' AND user_id IS NOT NULL
          GROUP BY user_id HAVING COUNT(*) >= 2) t) AS returning`,
  );
  const r = row ?? { attended: 0, no_show: 0, members: 0, returning: 0 };
  const seen = r.attended + r.no_show;
  return { ...r, noShowRate: seen ? Math.round((r.no_show / seen) * 100) : 0 };
}

export const monthLabel = (ym: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${ym}-15T12:00:00Z`));
