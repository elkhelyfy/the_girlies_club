/**
 * Class recipes for dashboard forms and panels, so every new page shares one
 * look (Tailwind utilities, logo palette).
 */
export const ui = {
  panel: "rounded-3xl bg-cream-50 p-5 ring-1 ring-wine-600/10 sm:p-7",
  panelDark: "grain rounded-3xl bg-wine-900 p-5 text-cream-100 sm:p-7",
  eyebrow: "font-script text-xl text-wine-500",
  h2: "font-display text-2xl font-semibold text-wine-800",
  label: "block space-y-1.5 text-sm font-medium text-wine-900",
  hint: "block text-xs font-normal text-wine-950/55",
  input:
    "block h-11 w-full rounded-xl border border-wine-600/15 bg-white/70 px-3.5 text-[0.95rem] text-wine-950 placeholder:text-wine-950/35 focus:border-wine-600 focus:outline-none focus:ring-4 focus:ring-wine-600/10",
  textarea:
    "block min-h-24 w-full rounded-xl border border-wine-600/15 bg-white/70 px-3.5 py-2.5 text-[0.95rem] text-wine-950 placeholder:text-wine-950/35 focus:border-wine-600 focus:outline-none focus:ring-4 focus:ring-wine-600/10",
  btn: "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-wine-600 px-5 text-sm font-medium text-cream-100 transition-[background-color,transform] hover:bg-wine-700 active:scale-[0.97] disabled:opacity-60",
  btnSm: "inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-wine-600 px-4 text-sm font-medium text-cream-100 transition-colors hover:bg-wine-700",
  btnGhost:
    "inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-wine-600/60 px-5 text-sm font-medium text-wine-700 transition-colors hover:bg-wine-600 hover:text-cream-100",
  btnGhostSm:
    "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-wine-600/30 px-4 text-sm font-medium text-wine-700 transition-colors hover:bg-wine-600 hover:text-cream-100",
  btnDangerSm:
    "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[#b42318]/40 px-4 text-sm font-medium text-[#b42318] transition-colors hover:bg-[#b42318] hover:text-white",
  chip: "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold",
  tab: "inline-flex h-10 items-center gap-2 rounded-full border border-wine-600/15 bg-cream-50 px-4 text-sm font-medium text-wine-800 transition-colors hover:border-wine-600/40 aria-[current=page]:border-wine-600 aria-[current=page]:bg-wine-600 aria-[current=page]:text-cream-100",
  empty: "rounded-2xl border-2 border-dashed border-wine-200 px-5 py-10 text-center text-sm text-wine-950/60",
  table: "w-full text-left text-sm",
  th: "border-b border-wine-600/10 px-3 py-2.5 text-[0.7rem] font-semibold tracking-[0.14em] text-wine-950/45 uppercase",
  td: "border-b border-wine-600/5 px-3 py-3 align-middle",
} as const;

/** "Sat 12 Dec" from YYYY-MM-DD. */
export const shortDay = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`))
    : "";
