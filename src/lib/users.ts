import { isRole } from "./roles";
import { todayISO } from "./content";
import { all, exec, get } from "./db";
import { countedSql, loyaltyConfig } from "./loyalty";
import { MAX_PASSWORD, MIN_PASSWORD, hashPassword, type Role } from "./userAuth";

/**
 * The admin side of accounts: list, search, create, edit, pause and delete.
 * Two rules keep the site safe: there is always at least one active admin,
 * and an admin can't pause or delete their own account from here.
 */

export type AdminUserRow = {
  id: number;
  username: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  active: number;
  bonus_circles: number;
  created_at: string;
  bookings: number;
  upcoming: number;
  attended: number;
  circles: number;
  last_visit: string | null;
  /** Date of her latest booking that wasn't cancelled. */
  last_booking: string | null;
  no_shows: number;
  /** DH of her bookings marked paid. */
  spent: number;
};

export type UserFilter = { q?: string; role?: "" | Role; status?: "" | "active" | "paused" };

/** One row per account. `attended` is what fills circles (bookings or check-ins, as the owner chose). */
const rowSql = (counted: string) => `
  SELECT u.id, u.username, u.name, u.email, u.phone, u.role, u.active, u.bonus_circles, u.created_at,
    (SELECT COUNT(*)::int FROM reservations r WHERE r.user_id = u.id AND r.status <> 'cancelled') AS bookings,
    (SELECT COUNT(*)::int FROM reservations r JOIN events e ON e.id = r.event_id
      WHERE r.user_id = u.id AND r.status IN ('pending','confirmed','waitlist') AND e.date >= ?) AS upcoming,
    (SELECT COUNT(*)::int FROM reservations r WHERE r.user_id = u.id AND ${counted}) AS attended,
    (SELECT COUNT(*)::int FROM reservations r WHERE r.user_id = u.id AND r.status = 'no_show') AS no_shows,
    (SELECT MAX(e.date) FROM reservations r JOIN events e ON e.id = r.event_id
      WHERE r.user_id = u.id AND r.status = 'attended') AS last_visit,
    (SELECT MAX(e.date) FROM reservations r JOIN events e ON e.id = r.event_id
      WHERE r.user_id = u.id AND r.status <> 'cancelled') AS last_booking,
    (SELECT COALESCE(SUM(COALESCE(r.total, r.seats * e.price) - r.discount), 0)::int FROM reservations r JOIN events e ON e.id = r.event_id
      WHERE r.user_id = u.id AND r.payment = 'paid') AS spent
  FROM users u`;

const withCircles = (r: Omit<AdminUserRow, "circles">): AdminUserRow => ({ ...r, circles: Math.max(0, r.attended + r.bonus_circles) });

export async function listUsers(f: UserFilter = {}): Promise<AdminUserRow[]> {
  const where: string[] = [];
  const params: (string | number)[] = [todayISO()];
  const q = (f.q ?? "").trim().toLowerCase().replace(/^@/, "");
  if (q) {
    where.push("(lower(u.name) LIKE ? OR lower(u.username) LIKE ? OR lower(u.email) LIKE ? OR u.phone LIKE ?)");
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    params.push(like, like, like, like);
  }
  if (isRole(f.role)) {
    where.push("u.role = ?");
    params.push(f.role);
  }
  if (f.status === "active") where.push("u.active = 1");
  if (f.status === "paused") where.push("u.active = 0");
  const { counts } = await loyaltyConfig();
  const rows = await all<Omit<AdminUserRow, "circles">>(
    `${rowSql(countedSql(counts))} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY u.role = 'admin' DESC, u.role = 'manager' DESC, u.created_at DESC, u.id DESC`,
    params,
  );
  return rows.map(withCircles);
}

export async function getUserRow(id: number): Promise<AdminUserRow | undefined> {
  const { counts } = await loyaltyConfig();
  const row = await get<Omit<AdminUserRow, "circles">>(`${rowSql(countedSql(counts))} WHERE u.id = ?`, [todayISO(), id]);
  return row && withCircles(row);
}

export async function userCounts() {
  const row = await get<{ total: number; admins: number; paused: number; new_month: number }>(
    `SELECT COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE role = 'admin')::int AS admins,
       COUNT(*) FILTER (WHERE active = 0)::int AS paused,
       COUNT(*) FILTER (WHERE created_at >= ?)::int AS new_month
     FROM users`,
    [`${todayISO().slice(0, 7)}-01 00:00:00`],
  );
  return row ?? { total: 0, admins: 0, paused: 0, new_month: 0 };
}

export const userBookings = (userId: number) =>
  all<{
    id: number;
    code: string;
    status: string;
    seats: number;
    checked_in_at: string | null;
    event_id: number;
    event_name: string;
    date: string;
    start_time: string;
  }>(
    `SELECT r.id, r.code, r.status, r.seats, r.checked_in_at, e.id AS event_id, e.name AS event_name, e.date, e.start_time
     FROM reservations r JOIN events e ON e.id = r.event_id
     WHERE r.user_id = ? ORDER BY e.date DESC, e.start_time DESC`,
    [userId],
  );

/* --- validation ------------------------------------------------------------- */

export type AccountFields = { username: string; name: string; email: string; phone: string };

function cleanFields(input: AccountFields): AccountFields | { error: string } {
  const username = input.username.trim().toLowerCase().replace(/^@/, "");
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const phone = input.phone.trim();
  if (username.length < 3 || username.length > 30 || !/^[a-z0-9_.]+$/.test(username)) {
    return { error: "Usernames are 3–30 letters, numbers, dots or underscores." };
  }
  if (name.length < 2 || name.length > 80) return { error: "Add a name (2–80 characters)." };
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email doesn't look right." };
  const digits = phone.replace(/\D/g, "");
  if (phone && (digits.length < 9 || digits.length > 15 || phone.length > 30)) {
    return { error: "Phone numbers have 9 to 15 digits, e.g. 06 12 34 56 78." };
  }
  return { username, name, email, phone };
}

async function taken(fields: AccountFields, exceptId: number | null): Promise<string | null> {
  const clash = await get<{ username: string; email: string }>(
    "SELECT username, email FROM users WHERE (lower(username) = ? OR lower(email) = ?) AND id <> ?",
    [fields.username, fields.email, exceptId ?? 0],
  );
  if (!clash) return null;
  return clash.username.toLowerCase() === fields.username ? "That username is taken." : "Another account uses that email.";
}

const checkPassword = (p: string) =>
  p.length < MIN_PASSWORD
    ? `Passwords need at least ${MIN_PASSWORD} characters.`
    : p.length > MAX_PASSWORD
      ? "That password is too long."
      : null;

async function otherActiveAdmins(userId: number): Promise<number> {
  const row = await get<{ n: number }>("SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin' AND active = 1 AND id <> ?", [userId]);
  return row?.n ?? 0;
}

/* --- actions ---------------------------------------------------------------- */

export async function createUser(input: AccountFields & { role: Role; password: string }): Promise<{ id?: number; error?: string }> {
  const fields = cleanFields(input);
  if ("error" in fields) return fields;
  const pw = checkPassword(input.password);
  if (pw) return { error: pw };
  const clash = await taken(fields, null);
  if (clash) return { error: clash };
  const role: Role = isRole(input.role) ? input.role : "member";
  try {
    const row = await get<{ id: number }>(
      `INSERT INTO users (username, name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
      [fields.username, fields.name, fields.email, fields.phone, hashPassword(input.password), role],
    );
    return { id: row!.id };
  } catch (e) {
    if (/unique|duplicate/i.test(String((e as Error)?.message))) return { error: "That username or email is already registered." };
    throw e;
  }
}

export async function updateUser(
  id: number,
  input: AccountFields & { role: Role; active: number },
  actingAdminId: number,
): Promise<{ error?: string }> {
  const fields = cleanFields(input);
  if ("error" in fields) return fields;
  const current = await get<{ role: Role; active: number }>("SELECT role, active FROM users WHERE id = ?", [id]);
  if (!current) return { error: "Unknown account." };
  const clash = await taken(fields, id);
  if (clash) return { error: clash };

  const role: Role = isRole(input.role) ? input.role : "member";
  const active = input.active ? 1 : 0;
  const losesAdmin = current.role === "admin" && current.active === 1 && (role !== "admin" || !active);
  if (losesAdmin && (await otherActiveAdmins(id)) < 1) return { error: "There must always be at least one active admin." };
  if (id === actingAdminId && !active) return { error: "You can't pause your own account." };
  if (id === actingAdminId && role !== "admin") return { error: "Ask another admin to remove your admin role." };

  await exec("UPDATE users SET username = ?, name = ?, email = ?, phone = ?, role = ?, active = ? WHERE id = ?", [
    fields.username,
    fields.name,
    fields.email,
    fields.phone,
    role,
    active,
    id,
  ]);
  return {};
}

/** Sets a new password. This also signs the account out everywhere (see the session stamp in userAuth). */
export async function setPassword(id: number, password: string): Promise<{ error?: string }> {
  const pw = checkPassword(password);
  if (pw) return { error: pw };
  await exec("UPDATE users SET password_hash = ? WHERE id = ?", [hashPassword(password), id]);
  return {};
}

export async function setActive(id: number, active: boolean, actingAdminId: number): Promise<{ error?: string }> {
  if (id === actingAdminId) return { error: "You can't pause your own account." };
  const current = await get<{ role: Role; active: number }>("SELECT role, active FROM users WHERE id = ?", [id]);
  if (!current) return { error: "Unknown account." };
  if (!active && current.role === "admin" && (await otherActiveAdmins(id)) < 1) {
    return { error: "There must always be at least one active admin." };
  }
  await exec("UPDATE users SET active = ? WHERE id = ?", [active ? 1 : 0, id]);
  return {};
}

/** Deletes the account. Their bookings stay (unlinked) so the event history is intact. */
export async function deleteUser(id: number, actingAdminId: number): Promise<{ error?: string }> {
  if (id === actingAdminId) return { error: "You can't delete your own account." };
  const current = await get<{ role: Role }>("SELECT role FROM users WHERE id = ?", [id]);
  if (!current) return { error: "Unknown account." };
  if (current.role === "admin" && (await otherActiveAdmins(id)) < 1) return { error: "There must always be at least one active admin." };
  await exec("DELETE FROM users WHERE id = ?", [id]);
  return {};
}
