import type { APIRoute } from "astro";
import { memberDirectory, readQuery } from "../../lib/memberDirectory";

/** The members table as a spreadsheet, with the same filters as the page. Staff-only via middleware. */
export const GET: APIRoute = async ({ url }) => {
  const { rows } = await memberDirectory(readQuery(url.searchParams));

  // Quote every cell, and defuse leading = + - @ so spreadsheets don't run it.
  const cell = (value: string | number | null) => `"${String(value ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const lines: (string | number | null)[][] = [
    ["name", "username", "email", "phone", "role", "status", "circles", "rewards_ready", "bookings", "upcoming", "no_shows", "last_booking", "spent_dh", "joined"],
    ...rows.map((u) => [
      u.name, u.username, u.email, u.phone, u.role, u.active ? "active" : "paused", u.circles, u.rewardReady, u.bookings, u.upcoming,
      u.no_shows, u.last_booking, u.spent, u.created_at.slice(0, 10),
    ]),
  ];
  const csv = "﻿" + lines.map((l) => l.map(cell).join(",")).join("\r\n"); // BOM so Excel reads accents
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="members-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
};
