import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { PiArrowRight, PiInstagramLogo, PiList, PiX } from "react-icons/pi";

type Link = { label: string; href: string };

interface Props {
  links: Link[];
  account: Link[];
  instagramUrl: string;
  handle: string;
}

/** Full-height drawer for small screens. */
export default function MobileMenu({ links, account, instagramUrl, handle }: Props) {
  const [open, setOpen] = useState(false);
  // The drawer is portalled to <body>: the sticky header uses backdrop-filter,
  // which would otherwise trap position:fixed children inside its own box.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    document.documentElement.style.overflow = open ? "hidden" : "";
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        aria-expanded={open}
        aria-controls="mobile-menu"
        className="grid size-11 place-items-center rounded-full bg-wine-600 text-cream-100 transition-transform active:scale-95"
      >
        <PiList className="size-5" aria-hidden="true" />
      </button>

      {mounted && createPortal(
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              key="scrim"
              className="fixed inset-0 z-[60] bg-wine-950/50 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setOpen(false)}
            />
            <motion.nav
              key="panel"
              id="mobile-menu"
              aria-label="Mobile"
              className="fixed inset-y-0 right-0 z-[61] flex w-[min(88vw,380px)] flex-col overflow-y-auto bg-wine-700 px-7 pt-6 pb-10 text-cream-100 shadow-2xl"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
            >
              <div className="flex items-center justify-between">
                <span className="font-script text-3xl text-cream-200">menu</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close menu"
                  className="grid size-11 place-items-center rounded-full bg-cream-200 text-wine-700 transition-transform active:scale-95"
                >
                  <PiX className="size-5" aria-hidden="true" />
                </button>
              </div>

              <ul className="mt-10 space-y-1">
                {links.map((link, i) => (
                  <motion.li
                    key={link.href}
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.06 + i * 0.04, duration: 0.3 }}
                  >
                    <a
                      href={link.href}
                      onClick={() => setOpen(false)}
                      className="font-display flex items-center justify-between border-b border-cream-200/15 py-4 text-2xl font-medium"
                    >
                      {link.label}
                      <PiArrowRight className="size-5 opacity-60" aria-hidden="true" />
                    </a>
                  </motion.li>
                ))}
              </ul>

              <div className="mt-8 flex flex-wrap gap-3">
                {account.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    className="rounded-full border border-cream-200/40 px-5 py-2.5 text-sm font-medium"
                  >
                    {link.label}
                  </a>
                ))}
              </div>

              <div className="mt-auto pt-10">
                <a
                  href="/calendar"
                  className="flex h-14 items-center justify-center gap-2 rounded-full bg-cream-200 font-medium text-wine-800"
                >
                  Book a seat <PiArrowRight aria-hidden="true" />
                </a>
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener"
                  className="mt-5 flex items-center justify-center gap-2 text-sm text-cream-200/80"
                >
                  <PiInstagramLogo className="size-5" aria-hidden="true" /> {handle}
                </a>
              </div>
            </motion.nav>
          </>
        )}
      </AnimatePresence>,
      document.body,
      )}
    </>
  );
}
