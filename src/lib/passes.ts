/**
 * The Girlies Pass: a monthly membership with a set number of workshops.
 * Members join the wait list from their dashboard; the studio turns it on.
 * A booking paid with the Pass carries its id, so we can count what's left.
 */
import { all, exec, get } from "./db";
import { todayISO } from "./content";

export const PASS_STATUS = {
  waitlist: { label: "On the wait list", short: "Wait list", color: "#9a5a0c", soft: "#fbefd9" },
  active: { label: "Active", short: "Active", color: "#15803d", soft: "#dcfce7" },
  paused: { label: "Paused", short: "Paused", color: "#920233", soft: "#fbe3ea" },
  ended: { label: "Ended", short: "Ended", color: "#4b5563", soft: "#e5e7eb" },
} as const;
export type PassStatus = keyof typeof PASS_STATUS;
export const PASS_STATUS_KEYS = Object.keys(PASS_STATUS) as PassStatus[];

export type Pass = {
  id: number;
  user_id: number;
  status: PassStatus;
  sessions_per_month: number;
  price: number;
  started_on: string | null;
  renews_on: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  /* computed */
  used_this_month: number;
  /* joined (studio list) */
  name?: string;
  username?: string;
  phone?: string;
};

const USED = `(SELECT COALESCE(SUM(r.seats), 0)::int FROM reservations r JOIN events e ON e.id = r.event_id
  WHERE (r.pass_id = p.id OR (r.payment = 'pass' AND r.user_id = p.user_id))
    AND r.status IN ('pending','confirmed','attended') AND substr(e.date, 1, 7) = substr(?, 1, 7))`;

export const getPass = (userId: number) =>
  get<Pass>(`SELECT p.*, ${USED} AS used_this_month FROM passes p WHERE p.user_id = ?`, [todayISO(), userId]);

export const passesList = () =>
  all<Pass>(
    `SELECT p.*, ${USED} AS used_this_month, u.name, u.username, u.phone
     FROM passes p JOIN users u ON u.id = p.user_id
     ORDER BY array_position(ARRAY['active','waitlist','paused','ended']::text[], p.status), p.created_at`,
    [todayISO()],
  );

export async function passCounts(): Promise<Record<PassStatus, number>> {
  const rows = await all<{ status: PassStatus; n: number }>("SELECT status, COUNT(*)::int AS n FROM passes GROUP BY status");
  const out = Object.fromEntries(PASS_STATUS_KEYS.map((k) => [k, 0])) as Record<PassStatus, number>;
  for (const r of rows) if (r.status in out) out[r.status] = r.n;
  return out;
}

/** Joins the wait list (or re-joins after it ended). Price comes from Site text. */
export async function joinWaitlist(userId: number, price: number): Promise<void> {
  await exec(
    `INSERT INTO passes (user_id, status, price) VALUES (?, 'waitlist', ?)
     ON CONFLICT (user_id) DO UPDATE SET status = CASE WHEN passes.status = 'ended' THEN 'waitlist' ELSE passes.status END,
       updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')`,
    [userId, price],
  );
}

export async function leaveWaitlist(userId: number): Promise<void> {
  await exec("DELETE FROM passes WHERE user_id = ? AND status = 'waitlist'", [userId]);
}

const addMonth = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
};

export async function updatePass(
  id: number,
  u: { status: PassStatus; sessions_per_month: number; price: number; renews_on: string | null; notes: string },
): Promise<void> {
  const current = await get<Pass>("SELECT * FROM passes WHERE id = ?", [id]);
  if (!current) return;
  // Turning a pass on for the first time starts it today and renews in a month.
  const starting = u.status === "active" && !current.started_on;
  const started = starting ? todayISO() : current.started_on;
  const renews = u.renews_on || (starting ? addMonth(todayISO()) : current.renews_on);
  await exec(
    `UPDATE passes SET status=?, sessions_per_month=?, price=?, started_on=?, renews_on=?, notes=?,
      updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS') WHERE id=?`,
    [u.status, u.sessions_per_month, u.price, started, renews, u.notes, id],
  );
}

/** Sessions left this month, or null when the pass isn't active. */
export const sessionsLeft = (p: Pass | undefined | null) =>
  p && p.status === "active" ? Math.max(0, p.sessions_per_month - p.used_this_month) : null;
