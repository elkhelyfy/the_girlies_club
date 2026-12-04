/**
 * Private events ("On se déplace"): a group asks for a session of its own —
 * a birthday, an EVJF, a team day. The studio quotes, takes a deposit and
 * turns the request into a private session (an event nobody else can book).
 */
import { all, exec, get } from "./db";
import { uniqueCode } from "./codes";
import { saveEvent } from "./bookings";
import { getWorkshop } from "./workshops";
import { FormError, int, oneOf, text } from "./forms";
import { cleanHandle, todayISO } from "./content";

export const REQUEST_STATUS = {
  new: { label: "New", hint: "Just arrived, nobody has replied yet", color: "#9a5a0c", soft: "#fbefd9" },
  contacted: { label: "In touch", hint: "We replied and are talking details", color: "#920233", soft: "#fbe3ea" },
  quoted: { label: "Quote sent", hint: "Waiting for her answer or the deposit", color: "#8e2f7d", soft: "#f6e4f1" },
  booked: { label: "Booked", hint: "Deposit received, the date is set", color: "#15803d", soft: "#dcfce7" },
  done: { label: "Done", hint: "The party happened", color: "#4b5563", soft: "#e5e7eb" },
  declined: { label: "Declined", hint: "Not possible, or she changed her mind", color: "#b42318", soft: "#fee4e2" },
} as const;
export type RequestStatus = keyof typeof REQUEST_STATUS;
export const REQUEST_STATUS_KEYS = Object.keys(REQUEST_STATUS) as RequestStatus[];
/** The statuses still being worked on, in pipeline order. */
export const OPEN_STATUSES: RequestStatus[] = ["new", "contacted", "quoted", "booked"];

export const OCCASIONS = ["Birthday", "EVJF / bridal shower", "Baby shower", "Team day", "Girls' night in", "Other"] as const;
export const VENUES = {
  home: "At home",
  venue: "A venue we book",
  studio: "At the studio",
} as const;
export type Venue = keyof typeof VENUES;
export const VENUE_KEYS = Object.keys(VENUES) as Venue[];

export const MIN_GUESTS = 4;
export const MAX_GUESTS = 40;

export type PrivateRequest = {
  id: number;
  code: string;
  user_id: number | null;
  name: string;
  phone: string;
  email: string;
  instagram: string;
  occasion: string;
  preferred_date: string | null;
  guests: number;
  workshop_id: number | null;
  venue: Venue;
  area: string;
  message: string;
  status: RequestStatus;
  quote: number | null;
  deposit: number;
  event_id: number | null;
  admin_notes: string;
  created_at: string;
  updated_at: string;
  /* joined */
  workshop_title: string | null;
  event_date: string | null;
};

const SELECT = `
  SELECT r.*, w.title AS workshop_title, e.date AS event_date
  FROM private_requests r
  LEFT JOIN workshops w ON w.id = r.workshop_id
  LEFT JOIN events e ON e.id = r.event_id`;

export type RequestInput = Pick<
  PrivateRequest,
  "name" | "phone" | "email" | "instagram" | "occasion" | "preferred_date" | "guests" | "workshop_id" | "venue" | "area" | "message"
> & { user_id: number | null };

export async function createRequest(r: RequestInput): Promise<PrivateRequest> {
  const code = await uniqueCode("PE", "private_requests", 4);
  const row = await get<{ id: number }>(
    `INSERT INTO private_requests (code, user_id, name, phone, email, instagram, occasion, preferred_date, guests, workshop_id,
      venue, area, message) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
    [code, r.user_id, r.name, r.phone, r.email, r.instagram, r.occasion, r.preferred_date, r.guests, r.workshop_id, r.venue, r.area, r.message],
  );
  return (await getRequest(row!.id))!;
}

export const getRequest = (id: number) => get<PrivateRequest>(`${SELECT} WHERE r.id = ?`, [id]);

export function listRequests(filter: { status?: RequestStatus | "open" | "all" } = {}): Promise<PrivateRequest[]> {
  const status = filter.status ?? "open";
  if (status === "all") return all<PrivateRequest>(`${SELECT} ORDER BY r.created_at DESC, r.id DESC`);
  if (status === "open") {
    return all<PrivateRequest>(
      `${SELECT} WHERE r.status IN (${OPEN_STATUSES.map((s) => `'${s}'`).join(",")})
       ORDER BY array_position(ARRAY['new','contacted','quoted','booked']::text[], r.status), r.created_at DESC`,
    );
  }
  return all<PrivateRequest>(`${SELECT} WHERE r.status = ? ORDER BY r.created_at DESC`, [status]);
}

export const memberRequests = (userId: number) =>
  all<PrivateRequest>(`${SELECT} WHERE r.user_id = ? ORDER BY r.created_at DESC`, [userId]);

export async function requestCounts(): Promise<Record<RequestStatus, number>> {
  const rows = await all<{ status: RequestStatus; n: number }>("SELECT status, COUNT(*)::int AS n FROM private_requests GROUP BY status");
  const out = Object.fromEntries(REQUEST_STATUS_KEYS.map((k) => [k, 0])) as Record<RequestStatus, number>;
  for (const r of rows) if (r.status in out) out[r.status] = r.n;
  return out;
}

export async function updateRequest(
  id: number,
  u: { status: RequestStatus; quote: number | null; deposit: number; admin_notes: string },
): Promise<void> {
  await exec(
    `UPDATE private_requests SET status=?, quote=?, deposit=?, admin_notes=?,
      updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS') WHERE id=?`,
    [u.status, u.quote, u.deposit, u.admin_notes, id],
  );
}

/** A member can withdraw a request while the studio hasn't booked it yet. */
export async function withdrawRequest(id: number, userId: number): Promise<{ error?: string }> {
  const r = await getRequest(id);
  if (!r || r.user_id !== userId) return { error: "Request not found." };
  if (!["new", "contacted", "quoted"].includes(r.status)) return { error: "This request is already booked. Message us to change it." };
  await exec(
    `UPDATE private_requests SET status='declined', admin_notes = admin_notes || ?,
      updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS') WHERE id=?`,
    [r.admin_notes ? "\nWithdrawn by her from her dashboard." : "Withdrawn by her from her dashboard.", id],
  );
  return {};
}

/**
 * Creates the private session for a request: a hidden event made from the
 * chosen workshop (or a plain one), sized for the group, marked booked.
 */
export async function makeSession(id: number, when: { date: string; start_time: string; end_time: string }): Promise<number> {
  const r = await getRequest(id);
  if (!r) throw new Error("Unknown request.");
  if (r.event_id) return r.event_id;
  const w = r.workshop_id ? await getWorkshop(r.workshop_id) : undefined;
  const perSeat = r.quote ? Math.round(r.quote / Math.max(1, r.guests)) : (w?.price ?? 250);
  const eventId = await saveEvent(null, {
    name: `${r.occasion} · ${r.name}`,
    craft: w?.craft ?? "Other",
    level: w?.level ?? "All levels",
    date: when.date,
    start_time: when.start_time,
    end_time: when.end_time,
    capacity: r.guests,
    held_seats: r.guests, // the whole table is hers
    price: perSeat,
    blurb: w?.summary ?? "",
    image: w?.image ?? null,
    alt: w?.alt ?? "",
    tone: "blush",
    is_new: 0,
    status: "closed",
    location_id: null,
    workshop_id: w?.id ?? null,
    visibility: "private",
    notes: `Private event ${r.code}. ${VENUES[r.venue]}${r.area ? ` · ${r.area}` : ""}.`,
  });
  await exec(
    `UPDATE private_requests SET event_id = ?, status = CASE WHEN status IN ('new','contacted','quoted') THEN 'booked' ELSE status END,
      updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS') WHERE id = ?`,
    [eventId, id],
  );
  return eventId;
}

/* --- the request form (public page and member dashboard) ------------------- */


/** Reads and checks the request form. Contact details default to her account's. */
export function requestFromForm(
  form: FormData,
  account?: { id: number; name: string; phone: string; email: string } | null,
): RequestInput {
  // Honeypot: real people never fill the hidden "website" field.
  if (String(form.get("website") ?? "")) throw new FormError("Something went wrong. Please try again.");
  const name = text(form, "name", { max: 80 }) || account?.name || "";
  if (name.length < 2) throw new FormError("Tell us your name.");
  const phone = text(form, "phone", { max: 30 }) || account?.phone || "";
  const email = (text(form, "email", { max: 254 }) || account?.email || "").toLowerCase();
  const instagram = cleanHandle(text(form, "instagram", { max: 60 }));
  if (!phone && !email && !instagram) throw new FormError("Add a phone number, an email or your Instagram so we can reply.");
  const when = text(form, "preferred_date", { max: 10 });
  if (when && (!/^\d{4}-\d{2}-\d{2}$/.test(when) || when < todayISO())) throw new FormError("Pick a date from today on, or leave it empty.");
  return {
    user_id: account?.id ?? null,
    name,
    phone,
    email,
    instagram,
    occasion: oneOf(form, "occasion", OCCASIONS, "Birthday"),
    preferred_date: when || null,
    guests: int(form, "guests", { min: MIN_GUESTS, max: MAX_GUESTS, fallback: 8 }),
    workshop_id: int(form, "workshop_id") || null,
    venue: oneOf(form, "venue", VENUE_KEYS, "home"),
    area: text(form, "area", { max: 80 }),
    message: text(form, "message", { max: 1000 }),
  };
}
