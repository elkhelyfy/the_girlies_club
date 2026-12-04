import { todayISO } from "./content";
import { all, exec, get, transaction, type Runner } from "./db";

/**
 * The loyalty programme, in circles (no points):
 *  - the owner decides what fills a circle: every booking (confirmed or came)
 *    or every check-in at the door (scanning the booking's QR code, or marking
 *    it "Came"), and how many circles one card holds (10 by default);
 *  - the team can also add or remove circles by hand (bonus_circles);
 *  - the team decides what each number of circles earns (loyalty_milestones).
 *    A milestone is earned once when the member reaches its number of circles;
 *    a repeating one is earned again every time that number comes round (10, 20…);
 *  - rewards are handed over at the studio and recorded in loyalty_redemptions,
 *    so the same reward can never be given twice for the same round.
 */

export type Milestone = {
  id: number;
  circles: number;
  title: string;
  description: string;
  emoji: string;
  repeats: number;
  /** gift: handed over at the studio · free_booking: one free seat, used when booking online. */
  kind: RewardKind;
  active: number;
  created_at: string;
};

export const REWARD_KINDS = {
  gift: { label: "A gift", hint: "Handed over at the studio" },
  free_booking: { label: "A free seat", hint: "Taken off her next booking automatically" },
} as const;
export type RewardKind = keyof typeof REWARD_KINDS;
export const isRewardKind = (v: unknown): v is RewardKind => typeof v === "string" && v in REWARD_KINDS;

export type Redemption = {
  id: number;
  user_id: number;
  milestone_id: number | null;
  title: string;
  circles: number;
  round: number;
  given_by: number | null;
  reservation_id?: number | null;
  created_at: string;
};

export type MilestoneProgress = Milestone & {
  /** Times the member has reached it (0 or 1 unless it repeats). */
  earned: number;
  given: number;
  /** Earned and not handed over yet. */
  ready: number;
  /** Circle count at which it is earned next, or null when it can't be earned again. */
  nextAt: number | null;
  /** Circles still to go to nextAt. */
  toGo: number;
};

export const MAX_CIRCLES_GOAL = 100;

/* --- the card: set by the owner ------------------------------------------------ */

export const LOYALTY_COUNTS = {
  booking: { label: "Every booking", hint: "A circle as soon as a booking is confirmed. It goes away again if she cancels or doesn't come." },
  visit: { label: "Every check-in", hint: "A circle only when the team checks her in at the door." },
} as const;
export type LoyaltyCounts = keyof typeof LOYALTY_COUNTS;
export const CARD_SIZES = { min: 3, max: 30 } as const;

export type LoyaltyConfig = { cardSize: number; counts: LoyaltyCounts };

export async function loyaltyConfig(run?: Runner): Promise<LoyaltyConfig> {
  const rows = await all<{ key: string; value: string }>(
    "SELECT key, value FROM settings WHERE key IN ('loyalty_card_size', 'loyalty_counts')",
    [],
    run,
  );
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const size = Number.parseInt(map.loyalty_card_size ?? "", 10);
  return {
    cardSize: Number.isFinite(size) ? Math.min(CARD_SIZES.max, Math.max(CARD_SIZES.min, size)) : 10,
    counts: map.loyalty_counts === "visit" ? "visit" : "booking",
  };
}

export async function saveLoyaltyConfig(c: LoyaltyConfig) {
  const size = String(Math.min(CARD_SIZES.max, Math.max(CARD_SIZES.min, Math.round(c.cardSize))));
  const pairs: [string, string][] = [
    ["loyalty_card_size", size],
    ["loyalty_counts", c.counts === "visit" ? "visit" : "booking"],
  ];
  for (const [key, value] of pairs) {
    await exec("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [key, value]);
  }
}

/** The SQL condition (on reservations `r`) for a booking that fills a circle. */
export const countedSql = (counts: LoyaltyCounts) =>
  counts === "visit" ? `r.status = 'attended'` : `r.status IN ('confirmed','attended')`;

/* --- counting -------------------------------------------------------------- */

async function circleParts(userId: number, run?: Runner) {
  const { counts } = await loyaltyConfig(run);
  const row = await get<{ attended: number; bonus: number }>(
    `SELECT
       (SELECT COUNT(*)::int FROM reservations r WHERE r.user_id = u.id AND ${countedSql(counts)}) AS attended,
       u.bonus_circles AS bonus
     FROM users u WHERE u.id = ?`,
    [userId],
    run,
  );
  const attended = row?.attended ?? 0;
  const bonus = row?.bonus ?? 0;
  return { attended, bonus, circles: Math.max(0, attended + bonus) };
}

export const timesEarned = (m: Pick<Milestone, "circles" | "repeats">, circles: number) =>
  m.circles < 1 ? 0 : m.repeats ? Math.floor(circles / m.circles) : circles >= m.circles ? 1 : 0;

export function progressFor(milestones: Milestone[], circles: number, redemptions: Redemption[]): MilestoneProgress[] {
  return milestones.map((m) => {
    const earned = timesEarned(m, circles);
    const given = redemptions.filter((r) => r.milestone_id === m.id).length;
    const nextAt = m.repeats ? (earned + 1) * m.circles : earned ? null : m.circles;
    return {
      ...m,
      earned,
      given,
      ready: Math.max(0, earned - given),
      nextAt,
      toGo: nextAt === null ? 0 : Math.max(0, nextAt - circles),
    };
  });
}

/**
 * The card holds the number of circles the owner chose (10 by default). Once
 * it's full a new card starts; the full card stays on screen until the next circle.
 */
export function cardFor(circles: number, cardSize: number) {
  const size = Math.max(1, cardSize);
  const filled = circles === 0 ? 0 : ((circles - 1) % size) + 1;
  const cardNumber = circles === 0 ? 1 : Math.floor((circles - 1) / size) + 1;
  return { size, filled, cardNumber, cardsDone: Math.floor(circles / size) };
}

export const listMilestones = (opts: { includeInactive?: boolean } = {}, run?: Runner) =>
  all<Milestone>(
    `SELECT * FROM loyalty_milestones ${opts.includeInactive ? "" : "WHERE active = 1"} ORDER BY circles, id`,
    [],
    run,
  );

/** Everything the member area shows about one member's loyalty. */
export async function getMemberLoyalty(userId: number) {
  const [parts, milestones, redemptions, config] = await Promise.all([
    circleParts(userId),
    listMilestones(),
    all<Redemption>("SELECT * FROM loyalty_redemptions WHERE user_id = ? ORDER BY id DESC", [userId]),
    loyaltyConfig(),
  ]);
  const progress = progressFor(milestones, parts.circles, redemptions);
  const upcoming = progress.filter((p) => p.nextAt !== null).sort((a, b) => a.toGo - b.toGo || a.circles - b.circles);
  return {
    ...parts,
    config,
    card: cardFor(parts.circles, config.cardSize),
    milestones: progress,
    ready: progress.filter((p) => p.ready > 0),
    next: upcoming[0] ?? null,
    redemptions,
  };
}

export type MemberLoyalty = Awaited<ReturnType<typeof getMemberLoyalty>>;

/** "3 more circles to A free workshop", or what's waiting. */
export function loyaltyHint(l: Pick<MemberLoyalty, "ready" | "next" | "circles">): string {
  if (l.ready.length) {
    const r = l.ready[0];
    return r.kind === "free_booking"
      ? `${r.title} is waiting for you. It comes off your next booking.`
      : `${r.title} is waiting for you. Ask the team at your next workshop.`;
  }
  if (l.next) {
    return `${l.next.toGo} more circle${l.next.toGo === 1 ? "" : "s"} to ${l.next.title}.`;
  }
  return l.circles ? "Every reward collected. More are on the way!" : "Come to your first workshop to fill your first circle.";
}

/* --- the member pass -------------------------------------------------------- */

/** The code on a member's pass, e.g. GM-00042. Scanning it opens the member at the door. */
export const memberPassCode = (userId: number) => `GM-${String(userId).padStart(5, "0")}`;

export function parsePassCode(raw: string): number | null {
  const m = raw.trim().toUpperCase().match(/^GM-?(\d{1,9})$/);
  return m ? Number(m[1]) : null;
}

/* --- the door: scanning a pass ----------------------------------------------- */

export type ScanMember = {
  id: number;
  name: string;
  username: string;
  phone: string;
  circles: number;
  ready: MilestoneProgress[];
  next: MilestoneProgress | null;
};

export type ScanResult =
  | { kind: "error"; message: string }
  | {
      kind: "booking";
      /** checked_in: done just now · already: was already in · needs_confirm: not today / odd status. */
      outcome: "checked_in" | "already" | "needs_confirm";
      warning?: string;
      reservation: {
        id: number;
        code: string;
        name: string;
        seats: number;
        status: string;
        checked_in_at: string | null;
        event_id: number;
        event_name: string;
        date: string;
        start_time: string;
      };
      member: ScanMember | null;
    }
  | { kind: "member"; member: ScanMember; bookingsToday: { id: number; code: string; event_name: string; status: string }[] };

async function scanMember(userId: number, run?: Runner): Promise<ScanMember | null> {
  const user = await get<{ id: number; name: string; username: string; phone: string }>(
    "SELECT id, name, username, phone FROM users WHERE id = ?",
    [userId],
    run,
  );
  if (!user) return null;
  // Sequential and on `run`: inside a transaction the embedded database has a single
  // connection, so a query sent outside it would wait for the transaction forever.
  const parts = await circleParts(userId, run);
  const milestones = await listMilestones({}, run);
  const redemptions = await all<Redemption>("SELECT * FROM loyalty_redemptions WHERE user_id = ?", [userId], run);
  const progress = progressFor(milestones, parts.circles, redemptions);
  const upcoming = progress.filter((p) => p.nextAt !== null).sort((a, b) => a.toGo - b.toGo);
  return { ...user, circles: parts.circles, ready: progress.filter((p) => p.ready > 0), next: upcoming[0] ?? null };
}

const CHECKABLE = ["pending", "confirmed", "waitlist", "no_show"];

/**
 * Handles one scan at the door. A booking code for a workshop happening today
 * checks the guest in straight away; anything unusual (another day, a
 * cancelled booking…) asks the team to confirm first, with `force`.
 */
export async function scanCode(raw: string, adminId: number, opts: { force?: boolean } = {}): Promise<ScanResult> {
  const code = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (!code) return { kind: "error", message: "Scan or type a code." };

  const passUser = parsePassCode(code);
  if (passUser !== null) {
    const member = await scanMember(passUser);
    if (!member) return { kind: "error", message: `No member with the pass ${code}.` };
    const bookingsToday = await all<{ id: number; code: string; event_name: string; status: string }>(
      `SELECT r.id, r.code, e.name AS event_name, r.status FROM reservations r JOIN events e ON e.id = r.event_id
       WHERE r.user_id = ? AND e.date = ? AND r.status <> 'cancelled' ORDER BY e.start_time`,
      [passUser, todayISO()],
    );
    return { kind: "member", member, bookingsToday };
  }

  return transaction(async (run) => {
    const r = await get<{
      id: number;
      code: string;
      name: string;
      seats: number;
      status: string;
      checked_in_at: string | null;
      user_id: number | null;
      event_id: number;
      event_name: string;
      date: string;
      start_time: string;
    }>(
      `SELECT r.id, r.code, r.name, r.seats, r.status, r.checked_in_at, r.user_id,
              e.id AS event_id, e.name AS event_name, e.date, e.start_time
       FROM reservations r JOIN events e ON e.id = r.event_id
       WHERE r.code = ? FOR UPDATE OF r`,
      [code],
      run,
    );
    if (!r) return { kind: "error", message: `No booking with the code ${code}.` };

    const { user_id, ...reservation } = r;
    const memberNow = async () => (user_id ? scanMember(user_id, run) : null);

    if (r.status === "attended") {
      return { kind: "booking", outcome: "already", reservation, member: await memberNow() };
    }

    const today = todayISO();
    let warning: string | undefined;
    if (r.status === "cancelled") warning = "This booking was cancelled.";
    else if (!CHECKABLE.includes(r.status)) warning = `This booking is marked “${r.status}”.`;
    else if (r.date > today) warning = "This workshop is on a later day.";
    else if (r.date < today) warning = "This workshop already happened.";
    else if (r.status === "waitlist") warning = "This guest is on the waiting list.";

    if (warning && !opts.force) {
      return { kind: "booking", outcome: "needs_confirm", warning, reservation, member: await memberNow() };
    }

    await exec(
      `UPDATE reservations SET status = 'attended',
         checked_in_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'), checked_in_by = ?,
         updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
       WHERE id = ?`,
      [adminId, r.id],
      run,
    );
    const fresh = { ...reservation, status: "attended", checked_in_at: new Date().toISOString().slice(0, 19).replace("T", " ") };
    return { kind: "booking", outcome: "checked_in", reservation: fresh, member: await memberNow() };
  });
}

/** Undo a check-in made by mistake: the booking goes back to confirmed and the circle disappears. */
export const undoCheckIn = (reservationId: number) =>
  exec(
    `UPDATE reservations SET status = 'confirmed', checked_in_at = NULL, checked_in_by = NULL,
       updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
     WHERE id = ? AND status = 'attended'`,
    [reservationId],
  );

/** Today's check-ins, newest first, for the scanner's side list. */
export const checkInsToday = () =>
  all<{ id: number; code: string; name: string; event_name: string; checked_in_at: string; user_id: number | null }>(
    `SELECT r.id, r.code, r.name, e.name AS event_name, r.checked_in_at, r.user_id
     FROM reservations r JOIN events e ON e.id = r.event_id
     WHERE r.status = 'attended' AND r.checked_in_at >= ?
     ORDER BY r.checked_in_at DESC LIMIT 30`,
    [`${todayISO()} 00:00:00`],
  );

/* --- handing rewards over ------------------------------------------------------ */

/**
 * Records that the team handed a reward over. Locks the member's row so two
 * taps (or two phones at the door) can't give the same round twice; the unique
 * index on (user, milestone, round) is the final guard.
 */
export async function giveReward(userId: number, milestoneId: number, adminId: number): Promise<{ error?: string; title?: string }> {
  return transaction(async (run) => {
    const user = await get<{ id: number }>("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId], run);
    if (!user) return { error: "Unknown member." };
    const m = await get<Milestone>("SELECT * FROM loyalty_milestones WHERE id = ?", [milestoneId], run);
    if (!m) return { error: "That reward no longer exists." };
    const { circles } = await circleParts(userId, run);
    const given = await get<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM loyalty_redemptions WHERE user_id = ? AND milestone_id = ?",
      [userId, milestoneId],
      run,
    );
    const round = (given?.n ?? 0) + 1;
    if (timesEarned(m, circles) < round) return { error: `Not earned yet: ${m.title} needs ${m.circles * (m.repeats ? round : 1)} circles.` };
    await exec(
      "INSERT INTO loyalty_redemptions (user_id, milestone_id, title, circles, round, given_by) VALUES (?, ?, ?, ?, ?, ?)",
      [userId, m.id, m.title, m.circles, round, adminId],
      run,
    );
    return { title: m.title };
  });
}

export const undoRedemption = (id: number) => exec("DELETE FROM loyalty_redemptions WHERE id = ?", [id]);

export const adjustCircles = (userId: number, delta: number) =>
  exec("UPDATE users SET bonus_circles = bonus_circles + ? WHERE id = ?", [delta, userId]);

/* --- milestones (the team decides what circles earn) ------------------------------ */

export type MilestoneInput = Pick<Milestone, "circles" | "title" | "description" | "emoji" | "repeats" | "kind" | "active">;

export async function saveMilestone(id: number | null, m: MilestoneInput): Promise<number> {
  if (id) {
    await exec(
      "UPDATE loyalty_milestones SET circles=?, title=?, description=?, emoji=?, repeats=?, kind=?, active=? WHERE id=?",
      [m.circles, m.title, m.description, m.emoji, m.repeats, m.kind, m.active, id],
    );
    return id;
  }
  const row = await get<{ id: number }>(
    "INSERT INTO loyalty_milestones (circles, title, description, emoji, repeats, kind, active) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
    [m.circles, m.title, m.description, m.emoji, m.repeats, m.kind, m.active],
  );
  return row!.id;
}

/** Past redemptions keep their title (milestone_id becomes NULL), so history survives. */
export const deleteMilestone = (id: number) => exec("DELETE FROM loyalty_milestones WHERE id = ?", [id]);

export type RecentRedemption = Redemption & { name: string; username: string };

export const recentRedemptions = (limit = 15) =>
  all<RecentRedemption>(
    `SELECT d.*, u.name, u.username FROM loyalty_redemptions d JOIN users u ON u.id = d.user_id
     ORDER BY d.id DESC LIMIT ?`,
    [limit],
  );

/** Members with at least one reward earned and not handed over yet. */
export async function rewardsWaiting(): Promise<{ id: number; name: string; username: string; circles: number; ready: MilestoneProgress[] }[]> {
  const { counts } = await loyaltyConfig();
  const [members, milestones, redemptions] = await Promise.all([
    all<{ id: number; name: string; username: string; circles: number }>(
      `SELECT u.id, u.name, u.username,
         GREATEST(0, u.bonus_circles + (SELECT COUNT(*)::int FROM reservations r WHERE r.user_id = u.id AND ${countedSql(counts)})) AS circles
       FROM users u WHERE u.role = 'member'`,
    ),
    listMilestones(),
    all<Redemption>("SELECT * FROM loyalty_redemptions"),
  ]);
  return members
    .map((m) => ({ ...m, ready: progressFor(milestones, m.circles, redemptions.filter((r) => r.user_id === m.id)).filter((p) => p.ready > 0) }))
    .filter((m) => m.ready.length > 0)
    .sort((a, b) => b.circles - a.circles);
}

/* --- free seats: a reward used when booking online ------------------------------ */

/**
 * The free-seat reward a member can use right now, if any. Reads on `run` so a
 * booking can check and use it inside its own transaction.
 */
export async function freeSeatReady(userId: number, run?: Runner): Promise<MilestoneProgress | null> {
  const parts = await circleParts(userId, run);
  const milestones = (await listMilestones({}, run)).filter((m) => m.kind === "free_booking");
  if (!milestones.length) return null;
  const redemptions = await all<Redemption>("SELECT * FROM loyalty_redemptions WHERE user_id = ?", [userId], run);
  return progressFor(milestones, parts.circles, redemptions).find((p) => p.ready > 0) ?? null;
}

/** Records the free seat as used on a booking. Call inside the booking's transaction. */
export async function useFreeSeat(userId: number, milestone: Milestone, reservationId: number, run: Runner) {
  const given = await get<{ n: number }>(
    "SELECT COUNT(*)::int AS n FROM loyalty_redemptions WHERE user_id = ? AND milestone_id = ?",
    [userId, milestone.id],
    run,
  );
  await exec(
    "INSERT INTO loyalty_redemptions (user_id, milestone_id, title, circles, round, reservation_id) VALUES (?, ?, ?, ?, ?, ?)",
    [userId, milestone.id, milestone.title, milestone.circles, (given?.n ?? 0) + 1, reservationId],
    run,
  );
}
