"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition, type FormEvent, type ReactNode } from "react";
import { buildFilterHref } from "@/lib/filter-params";

// One filter behaviour for every public list page (phase 4):
// - typing in a search field navigates after a ~300ms pause,
// - changing a select navigates immediately,
// - both use router.replace (no history spam), keep parameters the form
//   does not own, and reset to page 1,
// - the submit button stays as the no-JS fallback: without JavaScript
//   this is a plain GET form to the same action, exactly as before.

const SEARCH_DEBOUNCE_MS = 300;

type FilterFormProps = {
    action: string;
    ariaLabel: string;
    className?: string;
    children: ReactNode;
};

export function FilterForm({ action, ariaLabel, className, children }: FilterFormProps) {
    const router = useRouter();
    const timer = useRef<number | null>(null);
    // Pending state while the filtered page streams in: without it the
    // previous (possibly empty) list stays on screen with no signal,
    // which reads as a false "no results" during search.
    const [pending, startTransition] = useTransition();

    useEffect(
        () => () => {
            if (timer.current !== null) window.clearTimeout(timer.current);
        },
        [],
    );

    const navigate = (form: HTMLFormElement) => {
        if (timer.current !== null) {
            window.clearTimeout(timer.current);
            timer.current = null;
        }
        const entries = [...new FormData(form).entries()].map(
            ([name, value]) => [name, String(value)] as const,
        );
        const href = buildFilterHref(action, window.location.search, entries);
        startTransition(() => router.replace(href, { scroll: false }));
    };

    const onChange = (event: FormEvent<HTMLFormElement>) => {
        const target = event.target;
        if (target instanceof HTMLSelectElement) {
            navigate(event.currentTarget);
        } else if (
            target instanceof HTMLInputElement &&
            (target.type === "search" || target.type === "text")
        ) {
            const form = event.currentTarget;
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => navigate(form), SEARCH_DEBOUNCE_MS);
        }
    };

    const onSubmit = (event: FormEvent<HTMLFormElement>) => {
        // With JS, submit is the same instant navigation (Enter key or the
        // fallback button); without JS the browser does the GET itself.
        event.preventDefault();
        navigate(event.currentTarget);
    };

    return (
        <form
            method="get"
            action={action}
            aria-label={ariaLabel}
            className={className}
            onChange={onChange}
            onSubmit={onSubmit}
            aria-busy={pending}
        >
            {children}
            {pending ? (
                <p role="status" className="text-sm font-bold text-brand sm:col-span-2 lg:col-span-4">
                    جارٍ التحميل…
                </p>
            ) : null}
        </form>
    );
}
