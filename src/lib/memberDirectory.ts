/**
 * The members table: smart segments, search, sorting and paging over every
 * account. Shared by /dashboard/members and its CSV export, so both always
 * show the same people.
 */
import { todayISO } from "./content";
import { cardFor, loyaltyConfig, rewardsWaiting } from "./loyalty";
import { isRole, type Role } from "./roles";
import { listUsers, type AdminUserRow } from "./users";

export const SEGMENTS = {
  all: { label: "Everyone", hint: "Every account" },
  new: { label: "New", hint: "Joined in the last 30 days" },
  upcoming: { label: "Coming up", hint: "Has a booking ahead" },
  regulars: { label: "Regulars", hint: "3 bookings or more" },
  reward: { label: "Reward ready", hint: "Earned a reward not handed over yet" },
  sleeping: { label: "Sleeping", hint: "No booking for 90 days, nothing ahead" },
  never: { label: "Never booked", hint: "Signed up, no booking yet" },
  team: { label: "Team", hint: "Managers and admins" },
} as const;
export type Segment = keyof typeof SEGMENTS;
export const isSegment = (v: unknown): v is Segment => typeof v === "string" && v in SEGMENTS;

export const SORTS = {
  joined: "Newest first",
  name: "Name A–Z",
  circles: "Most circles",
  bookings: "Most bookings",
  last: "Latest booking",
  spent: "Most spent",
} as const;
export type Sort = keyof typeof SORTS;
export const isSort = (v: unknown): v is Sort => typeof v === "string" && v in SORTS;

export const PAGE_SIZE = 25;

export type DirectoryQuery = { q: string; segment: Segment; role: "" | Role; status: "" | "active" | "paused"; sort: Sort; page: number };

export function readQuery(params: URLSearchParams): DirectoryQuery {
  const role = params.get("role");
  const status = params.get("status");
  return {
    q: (params.get("q") ?? "").trim().slice(0, 80),
    segment: isSegment(params.get("segment")) ? (params.get("segment") as Segment) : "all",
    role: isRole(role) ? role : "",
    status: status === "active" || status === "paused" ? status : "",
    sort: isSort(params.get("sort")) ? (params.get("sort") as Sort) : "joined",
    page: Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1),
  };
}

const daysAgo = (n: number) => {
  const d = new Date(`${todayISO()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

export type DirectoryRow = AdminUserRow & { rewardReady: number; cardFilled: number; cardSize: number };

export async function memberDirectory(query: DirectoryQuery) {
  // One read of every account: the KPIs count everyone, the table shows the filter.
  const [everyone, waiting, config] = await Promise.all([listUsers({}), rewardsWaiting(), loyaltyConfig()]);
  const ready = new Map(waiting.map((w) => [w.id, w.ready.length]));
  const month = daysAgo(30);
  const quarter = daysAgo(90);

  const members = everyone.filter((u) => u.role === "member");
  const kpis = {
    members: members.length,
    newThisMonth: members.filter((u) => u.created_at.slice(0, 10) >= month).length,
    active: members.filter((u) => u.upcoming > 0 || (u.last_booking ?? "") >= quarter).length,
    rewardsWaiting: waiting.length,
  };

  const needle = query.q.toLowerCase().replace(/^@/, "");
  const digits = query.q.replace(/\D/g, "");
  const rows: DirectoryRow[] = everyone
    .filter((u) => !query.role || u.role === query.role)
    .filter((u) => !query.status || (query.status === "active" ? u.active === 1 : u.active === 0))
    .filter(
      (u) =>
        !needle ||
        [u.name, u.username, u.email].some((v) => v.toLowerCase().includes(needle)) ||
        (digits.length >= 3 && u.phone.replace(/\D/g, "").includes(digits)),
    )
    .map((u) => {
      const card = cardFor(u.circles, config.cardSize);
      return { ...u, rewardReady: ready.get(u.id) ?? 0, cardFilled: card.filled, cardSize: card.size };
    });
  const test: Record<Segment, (u: DirectoryRow) => boolean> = {
    all: () => true,
    new: (u) => u.role === "member" && u.created_at.slice(0, 10) >= month,
    upcoming: (u) => u.role === "member" && u.upcoming > 0,
    regulars: (u) => u.role === "member" && u.bookings >= 3,
    reward: (u) => u.role === "member" && u.rewardReady > 0,
    sleeping: (u) => u.role === "member" && u.bookings > 0 && u.upcoming === 0 && (u.last_booking ?? "") < quarter,
    never: (u) => u.role === "member" && u.bookings === 0,
    team: (u) => u.role !== "member",
  };

  const counts = Object.fromEntries((Object.keys(SEGMENTS) as Segment[]).map((s) => [s, rows.filter(test[s]).length])) as Record<Segment, number>;
  const filtered = rows.filter(test[query.segment]);

  const by: Record<Sort, (a: DirectoryRow, b: DirectoryRow) => number> = {
    joined: (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id,
    name: (a, b) => a.name.localeCompare(b.name),
    circles: (a, b) => b.circles - a.circles || a.name.localeCompare(b.name),
    bookings: (a, b) => b.bookings - a.bookings || a.name.localeCompare(b.name),
    last: (a, b) => (b.last_booking ?? "").localeCompare(a.last_booking ?? "") || a.name.localeCompare(b.name),
    spent: (a, b) => b.spent - a.spent || a.name.localeCompare(b.name),
  };
  filtered.sort(by[query.sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(query.page, pages);
  return {
    rows: filtered,
    pageRows: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    page,
    pages,
    counts,
    config,
    kpis,
  };
}
