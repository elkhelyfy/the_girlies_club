import type { APIRoute } from "astro";
import { isStaff } from "../../lib/roles";
import { giveReward, scanCode, undoCheckIn } from "../../lib/loyalty";
import { allow } from "../../lib/limit";

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

/**
 * The door scanner's API (managers and admins):
 *   { action: "scan", code, force? }  check a booking in, or look a member pass up
 *   { action: "undo", reservationId } undo a check-in made by mistake
 *   { action: "give", userId, milestoneId } hand a reward over
 */
export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user || !isStaff(user)) return json({ error: "Studio team only." }, 403);

  // A JSON body can't be sent by a plain cross-site <form>: that's our CSRF guard.
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Invalid request." }, 415);
  if (!allow(`scan:${user.id}`, 120, 60_000)) return json({ error: "Too many scans at once. Wait a moment." }, 429);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  try {
    switch (body.action) {
      case "scan": {
        const code = String(body.code ?? "").slice(0, 40);
        return json(await scanCode(code, user.id, { force: body.force === true }));
      }
      case "undo": {
        const id = Number(body.reservationId);
        if (!Number.isInteger(id)) return json({ error: "Unknown booking." }, 400);
        const changed = await undoCheckIn(id);
        return json(changed ? { ok: true } : { error: "That booking wasn't checked in." }, changed ? 200 : 400);
      }
      case "give": {
        const userId = Number(body.userId);
        const milestoneId = Number(body.milestoneId);
        if (!Number.isInteger(userId) || !Number.isInteger(milestoneId)) return json({ error: "Invalid reward." }, 400);
        const res = await giveReward(userId, milestoneId, user.id);
        return json(res.error ? { error: res.error } : { ok: true, title: res.title }, res.error ? 400 : 200);
      }
      default:
        return json({ error: "Unknown action." }, 400);
    }
  } catch (err) {
    console.error("scan failed", err);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
};
