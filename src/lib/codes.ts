import { randomInt } from "node:crypto";
import { get } from "./db";

/** Readable codes for people to say out loud: no 0/O, 1/I/L. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const randomPart = (length: number) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

/** A fresh `PREFIX-XXXXX` that isn't used yet in `table.code`. */
export async function uniqueCode(prefix: string, table: "private_requests" | "gift_cards", length = 5): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = `${prefix}-${randomPart(length)}`;
    const clash = await get<{ id: number }>(`SELECT id FROM ${table} WHERE code = ?`, [code]);
    if (!clash) return code;
  }
  throw new Error("Could not find a free code.");
}
