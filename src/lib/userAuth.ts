import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { AstroCookies } from "astro";
import { ADMIN_CODE } from "astro:env/server";
import { RESERVATION_STATUS, type ReservationStatus } from "./bookings";
import { todayISO } from "./content";
import { all, exec, get } from "./db";

import { isRole, type Role } from "./roles";
export { isAdmin, isStaff, type Role } from "./roles";

export type User = {
  id: number;
  role: Role;
  username: string;
  name: string;
  email: string;
  phone: string;
  password_hash: string;
  active: number;
  created_at: string;
};

export type SafeUser = Omit<User, "password_hash" | "active">;

export type RegisterInput = {
  username: string;
  name: string;
  email: string;
  phone: string;
  password: string;
};

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 200; // scrypt on a megabyte-long password is a cheap way to hog the CPU

export const USER_COOKIE = "girlies_member";
const SESSION_DAYS = 30;

/* --- password hashing ----------------------------------------------------- */

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, combined: string): boolean {
  try {
    const [salt, hash] = combined.split(":");
    if (!salt || !hash) return false;
    const computed = scryptSync(password, salt, 64).toString("hex");
    return timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(computed, "hex"));
  } catch {
    return false;
  }
}

/* --- session token signing ------------------------------------------------ */

/**
 * The signing key comes from SESSION_SECRET, or failing that is derived from
 * ADMIN_CODE. With neither set we use a random per-process key: members get
 * logged out on restart, but tokens can never be forged from a public default.
 */
const fallbackKey = randomBytes(32);
function getSessionKey(): Buffer {
  const secret = process.env.SESSION_SECRET || (ADMIN_CODE ? `girlies-member:${ADMIN_CODE}` : "");
  return secret ? createHash("sha256").update(secret).digest() : fallbackKey;
}

function signSession(payload: string): string {
  return createHmac("sha256", getSessionKey()).update(payload).digest("base64url");
}

function sameSignature(a: string, b: string): boolean {
  // Hash first so the comparison is constant-time even for different lengths.
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Changing the password changes this, which signs every other device out. */
const passwordStamp = (hash: string) => createHash("sha256").update(hash).digest("hex").slice(0, 12);

/**
 * Only same-site paths are accepted as a post-login destination: no "//host",
 * no "/\host" (browsers treat the backslash as a slash), no control
 * characters, and never back into the auth pages themselves.
 */
export function safeNext(raw: string | null | undefined, fallback = "/dashboard"): string {
  const value = (raw ?? "").trim();
  if (!value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f]/.test(value)) return fallback;
  try {
    const url = new URL(value, "http://local.invalid");
    if (url.origin !== "http://local.invalid") return fallback;
    if (/^\/(login|register|logout)(\/|$)/.test(url.pathname)) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

export async function startUserSession(cookies: AstroCookies, userId: number, secure: boolean) {
  const row = await get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", [userId]);
  if (!row) return;
  const expires = Date.now() + SESSION_DAYS * 24 * 3600_000;
  const payload = `${userId}.${expires}.${passwordStamp(row.password_hash)}`;
  const token = `${payload}.${signSession(payload)}`;

  cookies.set(USER_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires: new Date(expires),
  });
}

export function endUserSession(cookies: AstroCookies) {
  cookies.delete(USER_COOKIE, { path: "/" });
}

export async function getCurrentUser(cookies: AstroCookies): Promise<SafeUser | null> {
  const raw = cookies.get(USER_COOKIE)?.value;
  if (!raw) return null;

  const parts = raw.split(".");
  if (parts.length !== 4) return null;

  const [userIdStr, expiryStr, stamp, signature] = parts;
  if (!sameSignature(signature, signSession(`${userIdStr}.${expiryStr}.${stamp}`))) return null;

  const expiry = Number(expiryStr);
  if (Number.isNaN(expiry) || expiry < Date.now()) {
    endUserSession(cookies);
    return null;
  }

  const userId = Number(userIdStr);
  if (!Number.isInteger(userId)) return null;

  const user = await get<SafeUser & { password_hash: string; active: number }>(
    "SELECT id, username, name, email, phone, role, created_at, password_hash, active FROM users WHERE id = ?",
    [userId],
  );
  if (!user || !user.active || passwordStamp(user.password_hash) !== stamp) {
    // Deleted or suspended account, or the password was changed elsewhere: this cookie is dead.
    endUserSession(cookies);
    return null;
  }
  const { password_hash: _hash, active: _active, ...safe } = user;
  return safe;
}

/* --- register & login handlers -------------------------------------------- */

export async function registerUser(input: RegisterInput): Promise<{ user?: SafeUser; error?: string }> {
  const username = input.username.trim().toLowerCase();
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const phone = input.phone.trim();
  const password = input.password;

  if (!username) return { error: "Username is required." };
  if (!name) return { error: "Complete name is required." };
  if (!email) return { error: "Email is required." };
  if (!phone) return { error: "Phone number is required." };
  if (!password) return { error: "Password is required." };

  if (username.length < 3 || username.length > 30) {
    return { error: "Username must be between 3 and 30 characters." };
  }
  if (!/^[a-z0-9_.]+$/.test(username)) {
    return { error: "Username can only contain letters, numbers, underscores and periods." };
  }
  if (name.length > 80 || phone.length > 30 || email.length > 254) {
    return { error: "One of your details is too long." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Please enter a valid email address." };
  }
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 15) {
    return { error: "Please add a phone number we can reach on WhatsApp, e.g. 06 12 34 56 78." };
  }
  if (password.length < MIN_PASSWORD) {
    return { error: `Password must be at least ${MIN_PASSWORD} characters.` };
  }
  if (password.length > MAX_PASSWORD) {
    return { error: "That password is too long." };
  }

  const existingUsername = await get<{ id: number }>(
    "SELECT id FROM users WHERE lower(username) = lower(?)",
    [username],
  );
  if (existingUsername) {
    return { error: "That username is already taken. Please choose another." };
  }

  const existingEmail = await get<{ id: number }>(
    "SELECT id FROM users WHERE lower(email) = lower(?)",
    [email],
  );
  if (existingEmail) {
    return { error: "An account with that email already exists. Log in instead." };
  }

  const passwordHash = hashPassword(password);
  try {
    const user = await get<SafeUser>(
      // The very first account on a fresh site is the owner; everyone after is a member.
      `INSERT INTO users (username, name, email, phone, password_hash, role)
       VALUES (?, ?, ?, ?, ?, CASE WHEN NOT EXISTS (SELECT 1 FROM users) THEN 'admin' ELSE 'member' END)
       RETURNING id, username, name, email, phone, role, created_at`,
      [username, name, email, phone, passwordHash],
    );
    return { user };
  } catch (e) {
    // Two sign-ups racing for the same handle or email: the unique index wins.
    if (/unique|duplicate/i.test(String((e as Error)?.message))) {
      return { error: "That username or email is already registered. Try logging in instead." };
    }
    throw e;
  }
}

const DUMMY_HASH = hashPassword("not-a-real-password");

export async function loginUser(identifier: string, password: string): Promise<{ user?: SafeUser; error?: string }> {
  const trimmed = identifier.trim().toLowerCase();
  if (!trimmed || !password) {
    return { error: "Please enter your username or email, and your password." };
  }
  if (password.length > MAX_PASSWORD) return { error: "Invalid username/email or password." };

  const userWithPassword = await get<User>(
    "SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ?",
    [trimmed, trimmed],
  );

  if (!userWithPassword) {
    verifyPassword(password, DUMMY_HASH); // keeps the response time the same either way
    return { error: "Invalid username/email or password." };
  }

  const valid = verifyPassword(password, userWithPassword.password_hash);
  if (!valid) {
    return { error: "Invalid username/email or password." };
  }

  if (!userWithPassword.active) {
    return { error: "This account is paused. Message the studio if you think that's a mistake." };
  }

  const { password_hash: _, active: _active, ...safeUser } = userWithPassword;
  return { user: safeUser };
}

/* --- roles ---------------------------------------------------------------- */


/** Promote or demote an account. The last admin can't be demoted, so the site never loses its owner. */
export async function setUserRole(userId: number, role: Role): Promise<{ error?: string }> {
  if (!isRole(role)) return { error: "Unknown role." };
  if (role !== "admin") {
    const rest = await get<{ n: number }>("SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND id <> ?", [userId]);
    if (!rest || rest.n < 1) return { error: "There must be at least one admin." };
  }
  await exec("UPDATE users SET role = ? WHERE id = ?", [role, userId]);
  return {};
}

/* --- account changes ------------------------------------------------------ */

export async function updateProfile(userId: number, input: { name: string; phone: string }): Promise<{ error?: string }> {
  const name = input.name.trim();
  const phone = input.phone.trim();
  const digits = phone.replace(/\D/g, "");
  if (name.length < 2) return { error: "Tell us your name." };
  if (name.length > 80) return { error: "That name is too long." };
  if (digits.length < 9 || digits.length > 15 || phone.length > 30) {
    return { error: "Add a WhatsApp number we can reach, e.g. 06 12 34 56 78." };
  }
  await exec("UPDATE users SET name = ?, phone = ? WHERE id = ?", [name, phone, userId]);
  return {};
}

export async function changePassword(userId: number, current: string, next: string): Promise<{ error?: string }> {
  const row = await get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", [userId]);
  if (!row || current.length > MAX_PASSWORD || !verifyPassword(current, row.password_hash)) {
    return { error: "That's not your current password." };
  }
  if (next.length < MIN_PASSWORD) return { error: `Your new password needs at least ${MIN_PASSWORD} characters.` };
  if (next.length > MAX_PASSWORD) return { error: "That password is too long." };
  if (next === current) return { error: "Pick a password that's different from your current one." };
  await exec("UPDATE users SET password_hash = ? WHERE id = ?", [hashPassword(next), userId]);
  return {};
}

/* --- reservations --------------------------------------------------------- */

/** Reservation statuses a member can still act on (cancel, add to calendar). */
export const LIVE_STATUSES = ["pending", "confirmed", "waitlist"] as const;
const isLive = (status: string) => (LIVE_STATUSES as readonly string[]).includes(status);

/** Status chip for the member area: the shared colours with a member-friendly label. */
const MEMBER_LABELS: Record<ReservationStatus, string> = {
  pending: "Waiting for confirmation",
  confirmed: "Confirmed",
  waitlist: "Waiting list",
  attended: "Attended",
  no_show: "Missed",
  cancelled: "Cancelled",
};
export function memberStatus(status: string) {
  const known = RESERVATION_STATUS[status as ReservationStatus];
  if (!known) return { label: status, color: "#4b5563", soft: "#f3f4f6" };
  return { label: MEMBER_LABELS[status as ReservationStatus], color: known.color, soft: known.soft };
}

/** Upcoming and still alive: not cancelled, not a no-show, not already attended. */
export const isUpcomingLive = (r: { status: string; date: string }, today = todayISO()) =>
  isLive(r.status) && r.date >= today;

/**
 * A member's reservations. Only bookings made while logged in are linked to the
 * account: matching on email would let anyone read (or cancel) someone else's
 * bookings, since emails aren't verified.
 */
export async function getUserReservations(userId: number) {
  return all<{
    id: number;
    code: string;
    event_id: number;
    event_name: string;
    craft: string;
    date: string;
    start_time: string;
    end_time: string;
    status: string;
    seats: number;
    price: number;
    /** What the booking costs: group bookings with types have their own total, minus any reward. */
    amount: number;
    event_status: string;
    location_name: string | null;
    created_at: string;
  }>(
    `SELECT
       r.id, r.code, r.event_id, r.seats, r.status, r.created_at,
       e.name AS event_name, e.craft, e.date, e.start_time, e.end_time, e.price, e.status AS event_status,
       GREATEST(0, COALESCE(r.total, r.seats * e.price) - r.discount)::int AS amount,
       l.name AS location_name
     FROM reservations r
     JOIN events e ON r.event_id = e.id
     LEFT JOIN locations l ON e.location_id = l.id
     WHERE r.user_id = ?
     ORDER BY e.date DESC, e.start_time DESC`,
    [userId],
  );
}

/** Lets a member drop their own pending / confirmed / wait-listed seat before the day. */
export async function cancelUserReservation(userId: number, reservationId: number): Promise<{ ok: boolean; error?: string }> {
  const r = await get<{ id: number; status: string; date: string }>(
    `SELECT r.id, r.status, e.date FROM reservations r JOIN events e ON e.id = r.event_id
     WHERE r.id = ? AND r.user_id = ?`,
    [reservationId, userId],
  );
  if (!r) return { ok: false, error: "We couldn't find that booking." };
  if (!isLive(r.status)) return { ok: false, error: "This booking can't be cancelled any more." };
  if (r.date <= todayISO()) return { ok: false, error: "It's too late to cancel online. Message us directly." };

  const note = `Cancelled by the member on ${todayISO()}.`;
  await exec(
    `UPDATE reservations SET status = 'cancelled',
       admin_notes = CASE WHEN admin_notes = '' THEN ? ELSE admin_notes || chr(10) || ? END,
       updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
     WHERE id = ? AND user_id = ? AND status IN ('pending','confirmed','waitlist')`,
    [note, note, reservationId, userId],
  );
  return { ok: true };
}
