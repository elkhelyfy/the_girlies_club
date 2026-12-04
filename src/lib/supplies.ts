/**
 * Supplies: "everything on the table" is a promise. The studio keeps a count of
 * glasses, yarn and paints; each workshop format says what one seat uses, so
 * the dashboard can say what the next sessions need and what to reorder.
 */
import { all, exec, get, transaction } from "./db";
import { todayISO } from "./content";

export type Supply = {
  id: number;
  name: string;
  craft: string;
  unit: string;
  in_stock: number;
  reorder_at: number;
  cost: number;
  supplier: string;
  notes: string;
  active: number;
  created_at: string;
};

export type SupplyInput = Omit<Supply, "id" | "created_at" | "in_stock">;

export const isLow = (s: Pick<Supply, "in_stock" | "reorder_at">) => s.reorder_at > 0 && s.in_stock <= s.reorder_at;

/** 1.5 → "1.5", 2 → "2" */
export const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ""));

export const supplies = (opts: { includeInactive?: boolean } = {}) =>
  all<Supply>(`SELECT * FROM supplies ${opts.includeInactive ? "" : "WHERE active = 1"} ORDER BY craft, name`);

export const getSupply = (id: number) => get<Supply>("SELECT * FROM supplies WHERE id = ?", [id]);

export async function saveSupply(id: number | null, s: SupplyInput): Promise<number> {
  const values = [s.name, s.craft, s.unit, s.reorder_at, s.cost, s.supplier, s.notes, s.active];
  if (id) {
    await exec("UPDATE supplies SET name=?, craft=?, unit=?, reorder_at=?, cost=?, supplier=?, notes=?, active=? WHERE id=?", [...values, id]);
    return id;
  }
  const row = await get<{ id: number }>(
    "INSERT INTO supplies (name, craft, unit, reorder_at, cost, supplier, notes, active) VALUES (?,?,?,?,?,?,?,?) RETURNING id",
    values,
  );
  return row!.id;
}

export const deleteSupply = (id: number) => exec("DELETE FROM supplies WHERE id = ?", [id]);

/** A restock (+), a correction (±), always recorded. */
export async function moveStock(supplyId: number, change: number, reason: "restock" | "adjust", note: string, by: number) {
  await transaction(async (run) => {
    await run.query(
      "INSERT INTO stock_moves (supply_id, change, reason, note, by_user) VALUES ($1, $2, $3, $4, $5)",
      [supplyId, change, reason, note, by],
    );
    await run.query("UPDATE supplies SET in_stock = GREATEST(0, in_stock + $1) WHERE id = $2", [change, supplyId]);
  });
}

export type StockMove = { id: number; supply_id: number; name: string; unit: string; change: number; reason: string; note: string; event_name: string | null; created_at: string };

export const recentMoves = (limit = 25) =>
  all<StockMove>(
    `SELECT m.*, s.name, s.unit, e.name AS event_name FROM stock_moves m
     JOIN supplies s ON s.id = m.supply_id LEFT JOIN events e ON e.id = m.event_id
     ORDER BY m.created_at DESC, m.id DESC LIMIT ?`,
    [limit],
  );

/* --- prep list ---------------------------------------------------------------- */

const SEATS = `(e.held_seats + COALESCE((SELECT SUM(r.seats) FROM reservations r
  WHERE r.event_id = e.id AND r.status IN ('pending','confirmed','attended')), 0))`;

export type Need = { supply_id: number; name: string; unit: string; need: number; in_stock: number; reorder_at: number };

/** What the sessions in the next `days` days need, against what's on the shelf. */
export function upcomingNeeds(days = 14): Promise<Need[]> {
  const today = todayISO();
  const until = new Date(`${today}T12:00:00Z`);
  until.setUTCDate(until.getUTCDate() + days);
  return all<Need>(
    `SELECT s.id AS supply_id, s.name, s.unit, s.in_stock, s.reorder_at,
       SUM(${SEATS} * ws.per_seat)::real AS need
     FROM events e
     JOIN workshop_supplies ws ON ws.workshop_id = e.workshop_id
     JOIN supplies s ON s.id = ws.supply_id
     WHERE e.status IN ('open','closed') AND e.date BETWEEN ? AND ?
       AND NOT EXISTS (SELECT 1 FROM stock_moves m WHERE m.event_id = e.id AND m.reason = 'used')
     GROUP BY s.id ORDER BY (s.in_stock - SUM(${SEATS} * ws.per_seat)) ASC, s.name`,
    [today, until.toISOString().slice(0, 10)],
  );
}

/** What one session needs (for its event page). */
export const eventNeeds = (eventId: number) =>
  all<Need & { used: number }>(
    `SELECT s.id AS supply_id, s.name, s.unit, s.in_stock, s.reorder_at,
       (${SEATS} * ws.per_seat)::real AS need,
       (EXISTS (SELECT 1 FROM stock_moves m WHERE m.event_id = e.id AND m.supply_id = s.id AND m.reason = 'used'))::int AS used
     FROM events e
     JOIN workshop_supplies ws ON ws.workshop_id = e.workshop_id
     JOIN supplies s ON s.id = ws.supply_id
     WHERE e.id = ? ORDER BY s.name`,
    [eventId],
  );

/** Takes a session's materials out of stock, once. */
export async function markSessionUsed(eventId: number, by: number): Promise<number> {
  const needs = await eventNeeds(eventId);
  let moved = 0;
  await transaction(async (run) => {
    for (const n of needs) {
      if (n.used || n.need <= 0) continue;
      await run.query(
        "INSERT INTO stock_moves (supply_id, change, reason, event_id, by_user) VALUES ($1, $2, 'used', $3, $4)",
        [n.supply_id, -n.need, eventId, by],
      );
      await run.query("UPDATE supplies SET in_stock = GREATEST(0, in_stock - $1) WHERE id = $2", [n.need, n.supply_id]);
      moved++;
    }
  });
  return moved;
}

export async function lowStockCount(): Promise<number> {
  return (await get<{ n: number }>("SELECT COUNT(*)::int AS n FROM supplies WHERE active = 1 AND reorder_at > 0 AND in_stock <= reorder_at"))?.n ?? 0;
}
