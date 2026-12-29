"use client";

import Form from "next/form";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SearchIcon } from "@/components/ui/icons";
import { routes } from "@/lib/routes";

type SearchFieldProps = {
    /** Unique id on the page, used to link the label to the input. */
    id: string;
    className?: string;
    placeholder?: string;
};

type Suggestion = {
    kind: "club" | "team" | "competition" | "news";
    label: string;
    hint: string;
    href: string;
};

/**
 * Instant search box: grouped suggestions (clubs, teams, competitions,
 * news) appear while typing, fetched from /api/search. Submitting still
 * goes to the full search page (/search?q=...), so results stay shareable.
 */
export function SearchField({
    id,
    className = "",
    placeholder = "ابحث عن نادٍ أو فريق أو لاعب أو مدرب أو بطولة أو ملعب أو مباراة أو خبر...",
}: SearchFieldProps) {
    const [query, setQuery] = useState("");
    // Suggestions carry the query they answer, so a previous query's
    // suggestions can never linger while typing (2026-12-23 review).
    const [result, setResult] = useState<{ forQuery: string; items: Suggestion[] }>({
        forQuery: "",
        items: [],
    });
    const suggestions = result.forQuery === query.trim() ? result.items : [];
    const [open, setOpen] = useState(false);
    const abortRef = useRef<AbortController | null>(null);
    const rootRef = useRef<HTMLDivElement | null>(null);

    // Close on any pointer press outside the field (batch 7): the old
    // blur-timeout left the list covering page content (e.g. search
    // results) until focus moved. Submit/Escape/suggestion click also
    // close it below.
    useEffect(() => {
        if (!open) return;
        function onPointerDown(event: PointerEvent) {
            if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
        }
        document.addEventListener("pointerdown", onPointerDown);
        return () => document.removeEventListener("pointerdown", onPointerDown);
    }, [open]);

    useEffect(() => {
        const trimmed = query.trim();
        if (trimmed.length < 2) return;
        const timer = window.setTimeout(async () => {
            abortRef.current?.abort();
            const controller = new AbortController();
            abortRef.current = controller;
            try {
                const response = await fetch(
                    `/api/search?q=${encodeURIComponent(trimmed)}`,
                    { signal: controller.signal },
                );
                if (!response.ok) return;
                const data = (await response.json()) as { suggestions?: Suggestion[] };
                setResult({ forQuery: trimmed, items: data.suggestions ?? [] });
                setOpen(true);
            } catch {
                // Aborted or offline: suggestions just stay hidden.
            }
        }, 250);
        return () => window.clearTimeout(timer);
    }, [query]);

    return (
        <div ref={rootRef} className={`relative ${className}`}>
            <Form action={routes.search} role="search" className="relative" onSubmit={() => setOpen(false)}>
                <label htmlFor={id} className="sr-only">
                    بحث في الموقع
                </label>
                <SearchIcon className="pointer-events-none absolute inset-s-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
                <input
                    id={id}
                    name="q"
                    type="search"
                    autoComplete="off"
                    placeholder={placeholder}
                    value={query}
                    onChange={(event) => {
                        setQuery(event.target.value);
                        if (event.target.value.trim().length < 2) setOpen(false);
                    }}
                    onFocus={() => suggestions.length > 0 && setOpen(true)}
                    onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
                    className="h-11 w-full rounded-full border border-white/15 bg-white/10 ps-10 pe-4 text-sm text-ink placeholder:text-ink-muted focus:bg-white/15"
                />
            </Form>

            {open && query.trim().length >= 2 && suggestions.length > 0 ? (
                <ul
                    aria-label="اقتراحات البحث"
                    className="absolute inset-x-0 top-full z-50 mt-2 max-h-72 overflow-y-auto rounded-card border border-white/10 bg-navy-800 p-2 shadow-xl"
                >
                    {suggestions.map((item) => (
                        <li key={`${item.kind}-${item.href}`}>
                            <Link
                                href={item.href}
                                onClick={() => setOpen(false)}
                                className="flex min-h-11 flex-col justify-center rounded-chip px-3 py-2 transition-colors hover:bg-white/10"
                            >
                                <span className="font-medium leading-6">{item.label}</span>
                                <span className="text-xs leading-5 text-ink-muted">
                                    {item.hint}
                                </span>
                            </Link>
                        </li>
                    ))}
                    <li>
                        <Link
                            href={`${routes.search}?q=${encodeURIComponent(query.trim())}`}
                            onClick={() => setOpen(false)}
                            className="flex min-h-11 items-center rounded-chip px-3 py-2 font-medium text-brand transition-colors hover:bg-white/10"
                        >
                            كل نتائج البحث
                        </Link>
                    </li>
                </ul>
            ) : null}
        </div>
    );
}
