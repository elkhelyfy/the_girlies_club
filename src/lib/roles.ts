/**
 * Who can do what — decided by the account's role, never by the URL.
 *
 *   member   a client: books workshops, collects circles, shares her makes
 *   manager  the studio team: runs the workshops day to day
 *   admin    the owner: everything a manager does, plus people, money and
 *            the site's own settings
 *
 * Everyone lives under /dashboard. The middleware reads SECTION_ACCESS to
 * decide who may open a section, and the layouts read it to build the menus,
 * so the two can never disagree.
 */

export const ROLES = ["member", "manager", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  member: "Member",
  manager: "Manager",
  admin: "Admin",
};

type Who = { role?: string } | null | undefined;

export const isRole = (value: unknown): value is Role => ROLES.includes(value as Role);
export const isAdmin = (user: Who): boolean => user?.role === "admin";
/** Managers and admins: the people who run the studio. */
export const isStaff = (user: Who): boolean => user?.role === "admin" || user?.role === "manager";

/** member = clients only · staff = managers and admins · admin = the owner only. */
export type Access = "member" | "staff" | "admin";

export const SECTION_ACCESS: ReadonlyArray<readonly [path: string, access: Access]> = [
  // the owner
  ["/dashboard/settings", "admin"],
  ["/dashboard/faq", "admin"],
  ["/dashboard/subscribers", "admin"],
  ["/dashboard/reports", "admin"],
  // the studio team
  ["/dashboard/scan", "staff"],
  ["/dashboard/events", "staff"],
  ["/dashboard/workshops", "staff"],
  ["/dashboard/reservations", "staff"],
  ["/dashboard/requests", "staff"],
  ["/dashboard/locations", "staff"],
  ["/dashboard/people", "staff"],
  ["/dashboard/members", "staff"],
  ["/dashboard/loyalty", "staff"],
  ["/dashboard/passes", "staff"],
  ["/dashboard/gift-cards", "staff"],
  ["/dashboard/supplies", "staff"],
  ["/dashboard/wall", "staff"],
  ["/dashboard/testimonials", "staff"],
  // clients
  ["/dashboard/bookings", "member"],
  ["/dashboard/calendar", "member"],
  ["/dashboard/journey", "member"],
  ["/dashboard/fidelity", "member"],
  ["/dashboard/rewards", "member"],
  ["/dashboard/private", "member"],
  ["/dashboard/pass", "member"],
];

const inSection = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(path + "/") || pathname.startsWith(path + ".");

/** The access rule for a dashboard path, or null when every signed-in user may open it. */
export function accessFor(pathname: string): Access | null {
  const rule = SECTION_ACCESS.find(([path]) => inSection(pathname, path));
  return rule ? rule[1] : null;
}

export function allowed(user: Who, access: Access | null): boolean {
  if (!user) return false;
  if (access === null) return true;
  if (access === "member") return user.role === "member";
  if (access === "staff") return isStaff(user);
  return isAdmin(user);
}

export const canOpen = (user: Who, pathname: string): boolean => allowed(user, accessFor(pathname));
