/**
 * Removes emoji (pictographs, flags, keycaps and their joiners/variation
 * selectors) from text edited in /dashboard, so the landing page stays
 * emoji-free even when stored content contains them. The stored text is
 * left untouched.
 */
const EMOJI =
  /(?:(?![©®™])\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1F3FB}-\u{1F3FF}]|\u{20E3}|\u{FE0F}|\u{200D})+/gu;

export const noEmoji = (text: string | null | undefined): string =>
  (text ?? "").replace(EMOJI, "").replace(/[ \t]{2,}/g, " ").replace(/\s+([.,!?;:])/g, "$1").trim();
