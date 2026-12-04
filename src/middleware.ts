import { defineMiddleware } from "astro:middleware";
import { getSettings } from "./lib/content";
import { getCurrentUser } from "./lib/userAuth";
import { accessFor, allowed, isStaff } from "./lib/roles";

/**
 * One dashboard for everyone at /dashboard. What a signed-in account may open
 * is decided by its role (lib/roles.ts), not by the URL it came from.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, search } = context.url;

  const isAsset = pathname.startsWith("/media/") || pathname.startsWith("/_image") || pathname.startsWith("/_astro/");

  // Editable site text & the signed-in account, read once per page request.
  if (!isAsset) {
    context.locals.settings = await getSettings();
    context.locals.user = await getCurrentUser(context.cookies);
  }
  const user = context.locals.user;

  const isDashboard = pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  if (isDashboard) {
    if (!user) return context.redirect(`/login?next=${encodeURIComponent(pathname + search)}`);
    // A section the role can't open sends the account back to its own home.
    if (!allowed(user, accessFor(pathname))) return context.redirect("/dashboard");
  }

  // The studio team runs the events, it doesn't book them: a booking page opens
  // the event in the dashboard instead.
  if (isStaff(user)) {
    const booking = pathname.match(/^\/reserve\/(\d+)\/?$/);
    if (booking) return context.redirect(`/dashboard/events/${booking[1]}`);
  }

  const response = await next();

  if (isDashboard) {
    // Personal and studio pages: never cache them or let them be indexed.
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return response;
});
