import Link from "next/link";
import { ChevronDownIcon } from "@/components/ui/icons";
import type { FaqItem } from "@/content/faq";

// Accordion built on the native <details> element: it opens and closes with the keyboard
// (Enter or Space on the question) and needs no JavaScript.
export function FaqList({ items }: { items: readonly FaqItem[] }) {
    return (
        <div className="flex flex-col gap-3">
            {items.map((item) => (
                <details
                    key={item.question}
                    className="group surface-solid rounded-card transition-colors open:bg-navy-700"
                >
                    <summary className="flex min-h-14 list-none items-center justify-between gap-4 px-5 py-3 font-bold [&::-webkit-details-marker]:hidden">
                        <span>{item.question}</span>
                        <ChevronDownIcon className="size-5 shrink-0 text-brand transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="px-5 pb-5">
                        <p className="leading-8 text-ink-soft">{item.answer}</p>
                        {item.link ? (
                            <Link
                                href={item.link.href}
                                className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-brand transition-colors hover:text-brand-hover"
                            >
                                {item.link.label}
                            </Link>
                        ) : null}
                    </div>
                </details>
            ))}
        </div>
    );
}
