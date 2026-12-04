/**
 * Gift cards: "Offer a workshop to a friend". Sold at the studio or by DM,
 * worth one seat (or an amount in DH), redeemed on her booking.
 */
import { all, exec, get } from "./db";
import { uniqueCode } from "./codes";
import { todayISO } from "./content";

export const GIFT_STATUS = {
  active: { label: "Active", color: "#15803d", soft: "#dcfce7" },
  redeemed: { label: "Redeemed", color: "#4b5563", soft: "#e5e7eb" },
  cancelled: { label: "Cancelled", color: "#b42318", soft: "#fee4e2" },
} as const;
export type GiftStatus = keyof typeof GIFT_STATUS;

export type GiftCard = {
  id: number;
  code: string;
  kind: "seat" | "amount";
  value: number;
  buyer_name: string;
  buyer_contact: string;
  recipient_name: string;
  message: string;
  status: GiftStatus;
  paid: number;
  expires_on: string | null;
  redeemed_at: string | null;
  reservation_id: number | null;
  created_by: number | null;
  notes: string;
  created_at: string;
  /* joined */
  reservation_code: string | null;
};

const SELECT = `SELECT g.*, r.code AS reservation_code FROM gift_cards g LEFT JOIN reservations r ON r.id = g.reservation_id`;

export const giftValue = (g: Pick<GiftCard, "kind" | "value">) =>
  g.kind === "seat" ? `${g.value} workshop seat${g.value === 1 ? "" : "s"}` : `${g.value} DH`;

export const isExpired = (g: Pick<GiftCard, "expires_on" | "status">) =>
  g.status === "active" && !!g.expires_on && g.expires_on < todayISO();

export const giftCards = (status: GiftStatus | "all" = "all") =>
  status === "all"
    ? all<GiftCard>(`${SELECT} ORDER BY g.created_at DESC, g.id DESC`)
    : all<GiftCard>(`${SELECT} WHERE g.status = ? ORDER BY g.created_at DESC`, [status]);

export const getGiftCard = (id: number) => get<GiftCard>(`${SELECT} WHERE g.id = ?`, [id]);
export const findGiftCard = (code: string) => get<GiftCard>(`${SELECT} WHERE upper(g.code) = upper(?)`, [code.trim()]);

export type GiftInput = Pick<
  GiftCard,
  "kind" | "value" | "buyer_name" | "buyer_contact" | "recipient_name" | "message" | "paid" | "expires_on" | "notes"
>;

export async function createGiftCard(g: GiftInput, createdBy: number): Promise<GiftCard> {
  const code = await uniqueCode("GIFT", "gift_cards", 5);
  const row = await get<{ id: number }>(
    `INSERT INTO gift_cards (code, kind, value, buyer_name, buyer_contact, recipient_name, message, paid, expires_on, notes, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
    [code, g.kind, g.value, g.buyer_name, g.buyer_contact, g.recipient_name, g.message, g.paid, g.expires_on, g.notes, createdBy],
  );
  return (await getGiftCard(row!.id))!;
}

/** Marks a card used, against a booking reference (GC-XXXXX) when there is one. */
export async function redeemGiftCard(id: number, reservationCode: string): Promise<{ error?: string }> {
  const g = await getGiftCard(id);
  if (!g) return { error: "Unknown gift card." };
  if (g.status !== "active") return { error: "This gift card was already used or cancelled." };
  let reservationId: number | null = null;
  if (reservationCode.trim()) {
    const r = await get<{ id: number }>("SELECT id FROM reservations WHERE upper(code) = upper(?)", [reservationCode.trim()]);
    if (!r) return { error: "No booking with that reference." };
    reservationId = r.id;
    await exec("UPDATE reservations SET gift_card_id = ?, payment = 'gift' WHERE id = ?", [id, r.id]);
  }
  await exec(
    `UPDATE gift_cards SET status = 'redeemed', reservation_id = ?,
      redeemed_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS') WHERE id = ?`,
    [reservationId, id],
  );
  return {};
}

export const setGiftStatus = (id: number, status: GiftStatus) => exec("UPDATE gift_cards SET status = ? WHERE id = ?", [status, id]);
export const setGiftPaid = (id: number, paid: boolean) => exec("UPDATE gift_cards SET paid = ? WHERE id = ?", [paid ? 1 : 0, id]);
