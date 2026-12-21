"use client";

import { useSyncExternalStore } from "react";
import { formatNumber } from "@/lib/format";

// Visitor counter, honest version: the client's site shows a global live
// counter, but we have no backend counting all visitors yet, and inventing
// a global number would be fake. This counts THIS device's visits in
// localStorage and labels it as such. Swap the body for a real API count
// when the backend lands; the label then becomes plain «زوار».

const STORAGE_KEY = "egy-basketball-visit-count";

let cachedCount: number | null = null;

function getSnapshot(): number | null {
    if (cachedCount !== null) return cachedCount;
    try {
        const next = (Number.parseInt(localStorage.getItem(STORAGE_KEY) ?? "0", 10) || 0) + 1;
        localStorage.setItem(STORAGE_KEY, String(next));
        cachedCount = next;
    } catch {
        cachedCount = null;
    }
    return cachedCount;
}

function subscribe(): () => void {
    return () => {};
}

export function VisitorCounter() {
    const count = useSyncExternalStore(subscribe, getSnapshot, () => null);

    if (count === null) return null;

    return (
        <p className="mt-4 text-sm text-ink-muted" aria-label={`عدد زياراتك للموقع من هذا الجهاز: ${count}`}>
            <span aria-hidden="true">👁 </span>
            زياراتك من هذا الجهاز: {formatNumber(count)}
        </p>
    );
}
