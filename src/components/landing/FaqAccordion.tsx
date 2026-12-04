import * as Accordion from "@radix-ui/react-accordion";
import { PiPlusBold } from "react-icons/pi";

type Item = { id: number; question: string; answer: string };

/** FAQ list — Radix handles keyboard support and aria wiring. */
export default function FaqAccordion({ items }: { items: Item[] }) {
  return (
    <Accordion.Root type="single" collapsible defaultValue={items[0] ? String(items[0].id) : undefined} className="space-y-3">
      {items.map((item) => (
        <Accordion.Item
          key={item.id}
          value={String(item.id)}
          className="overflow-hidden rounded-3xl bg-cream-50 ring-1 ring-wine-600/10 transition-shadow data-[state=open]:shadow-[0_20px_40px_-28px] data-[state=open]:shadow-wine-900/50"
        >
          <Accordion.Header>
            <Accordion.Trigger className="group flex w-full items-center justify-between gap-6 px-6 py-5 text-left outline-none focus-visible:ring-2 focus-visible:ring-wine-600 focus-visible:ring-inset sm:px-7">
              <span className="font-display text-lg font-semibold text-wine-800 sm:text-xl">{item.question}</span>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-wine-100 text-wine-700 transition-[transform,background-color,color] duration-300 group-data-[state=open]:rotate-45 group-data-[state=open]:bg-wine-600 group-data-[state=open]:text-cream-100">
                <PiPlusBold className="size-4" aria-hidden="true" />
              </span>
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Content className="faq-content overflow-hidden">
            <p className="px-6 pb-6 leading-relaxed whitespace-pre-line text-wine-950/70 sm:px-7">{item.answer}</p>
          </Accordion.Content>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}
