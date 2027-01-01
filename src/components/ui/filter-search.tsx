"use client";

import { useRef } from "react";
import { useFilterFocusRestore } from "./filter-focus";

type FilterSearchProps = {
    /** Unique id on the page, used to link the label to the input. */
    id: string;
    name: string;
    label: string;
    placeholder?: string;
    value?: string;
};

// A labeled search field for filter forms. It is uncontrolled: the value comes from the URL,
// and the parent form resets it through a `key` after navigation. Focus and
// caret survive that reset while instant search is typing (filter-focus.ts).
export function FilterSearch({ id, name, label, placeholder, value }: FilterSearchProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    useFilterFocusRestore(id, inputRef);
    return (
        <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={id} className="text-sm text-ink-muted">
                {label}
            </label>
            <input
                ref={inputRef}
                id={id}
                name={name}
                type="search"
                autoComplete="off"
                defaultValue={value ?? ""}
                placeholder={placeholder}
                className="min-h-11 w-full rounded-chip border border-white/15 bg-navy-800 px-3 text-ink placeholder:text-ink-muted"
            />
        </div>
    );
}
