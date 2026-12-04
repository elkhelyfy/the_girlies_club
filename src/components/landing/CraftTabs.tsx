import { useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { motion } from "motion/react";
import { PiArrowRight, PiClock, PiConfetti, PiFlowerTulip, PiNeedle, PiPaintBrush, PiShoppingBag, PiWine, PiYarn } from "react-icons/pi";
import type { IconType } from "react-icons";

export type Craft = {
  id: string;
  tab: string;
  title: [string, string];
  body: string;
  note: string;
  image: { src: string; srcset: string; width: number; height: number };
  alt: string;
  /** Ask for this workshop as a private party. */
  href?: string;
};

// Matched on the format's slug, so new formats still get a fitting icon.
const ICONS: [RegExp, IconType][] = [
  [/glass|verre/, PiWine],
  [/mirror|miroir/, PiFlowerTulip],
  [/tote|bag|sac/, PiShoppingBag],
  [/crochet|knit|yarn/, PiYarn],
  [/broderie|embroider|stitch/, PiNeedle],
];
const iconFor = (id: string): IconType => ICONS.find(([re]) => re.test(id))?.[1] ?? PiPaintBrush;

/** The four crafts, as tabs. Keyboard arrows move between tabs (Radix). */
export default function CraftTabs({ crafts }: { crafts: Craft[] }) {
  const [active, setActive] = useState(crafts[0]?.id);
  // Only animate after the visitor switches tabs, so the server-rendered
  // first panel is visible before (and without) hydration.
  const [touched, setTouched] = useState(false);

  return (
    <Tabs.Root value={active} onValueChange={(v) => { setActive(v); setTouched(true); }} className="mt-14">
      <Tabs.List
        aria-label="Our crafts"
        className="mx-auto grid w-full max-w-3xl grid-cols-2 gap-1.5 rounded-[1.75rem] bg-wine-950/40 p-1.5 sm:flex sm:rounded-full"
      >
        {crafts.map((craft) => {
          const Icon = iconFor(craft.id);
          const selected = craft.id === active;
          return (
            <Tabs.Trigger
              key={craft.id}
              value={craft.id}
              className="relative flex h-12 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium text-cream-200/80 transition-colors outline-none hover:text-cream-100 focus-visible:ring-2 focus-visible:ring-cream-200 sm:flex-1 sm:text-[0.95rem]"
            >
              {selected && (
                <motion.span
                  layoutId="craft-pill"
                  className="absolute inset-0 rounded-full bg-cream-200"
                  transition={{ type: "spring", stiffness: 420, damping: 36 }}
                />
              )}
              <Icon className={`relative size-5 ${selected ? "text-wine-600" : ""}`} aria-hidden="true" />
              <span className={`relative ${selected ? "text-wine-800" : ""}`}>{craft.tab}</span>
            </Tabs.Trigger>
          );
        })}
      </Tabs.List>

      {crafts.map((craft) => (
        <Tabs.Content key={craft.id} value={craft.id} className="outline-none">
              <motion.div
                initial={touched ? { opacity: 0, y: 16 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
                className="mt-12 grid items-center gap-10 lg:grid-cols-2 lg:gap-16"
              >
                <div className="relative mx-auto w-full max-w-md">
                  <div className="absolute inset-0 translate-x-4 translate-y-4 rounded-[2.5rem] border-2 border-cream-200/30" aria-hidden="true" />
                  <img
                    src={craft.image.src}
                    srcSet={craft.image.srcset}
                    sizes="(min-width: 1024px) 440px, 90vw"
                    width={craft.image.width}
                    height={craft.image.height}
                    alt={craft.alt}
                    loading="lazy"
                    decoding="async"
                    className="relative aspect-[4/5] w-full rounded-[2.5rem] object-cover shadow-2xl shadow-wine-950/60"
                  />
                </div>

                <div className="text-center lg:text-left">
                  <h3 className="font-display text-4xl leading-tight font-semibold text-cream-200 sm:text-5xl">
                    {craft.title[0]} <span className="italic text-wine-300">{craft.title[1]}</span>
                  </h3>
                  <p className="mx-auto mt-5 max-w-lg text-lg leading-relaxed text-cream-200/80 lg:mx-0">{craft.body}</p>
                  <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-cream-200/10 px-4 py-2 text-sm text-cream-200">
                    <PiClock className="size-4" aria-hidden="true" />
                    {craft.note}
                  </p>
                  <div className="mt-8">
                    <a
                      href="#sessions"
                      className="group inline-flex h-12 items-center gap-2 rounded-full bg-cream-200 px-6 font-medium text-wine-800 transition-[background-color,transform] hover:bg-cream-50 active:scale-[0.97]"
                    >
                      See the next dates
                      <PiArrowRight className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </a>
                    {craft.href && (
                      <a
                        href={craft.href}
                        className="ml-3 inline-flex h-12 items-center gap-2 rounded-full border-2 border-cream-200/50 px-6 font-medium text-cream-100 transition-colors hover:bg-cream-200 hover:text-wine-800"
                      >
                        <PiConfetti aria-hidden="true" /> As a private party
                      </a>
                    )}
                  </div>
                </div>
              </motion.div>
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
