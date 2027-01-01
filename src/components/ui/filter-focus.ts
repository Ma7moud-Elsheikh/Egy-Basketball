"use client";

import { useLayoutEffect, type RefObject } from "react";

// The filter bars reset through a parent `key` after navigation, which
// remounts the fields. With instant search that remount happens while the
// visitor is still typing, so the field that held focus hands it (and the
// caret) to its replacement. External navigations (clear filters, back
// button) do not steal focus: nothing is stored unless the field itself
// was focused when it unmounted, and a stored hand-off expires quickly.

type FocusHandOff = { id: string; start: number | null; end: number | null; at: number };

let pending: FocusHandOff | null = null;

export function useFilterFocusRestore(
    id: string,
    ref: RefObject<HTMLInputElement | HTMLSelectElement | null>,
): void {
    useLayoutEffect(() => {
        const element = ref.current;
        if (pending && pending.id === id && Date.now() - pending.at < 2000 && element) {
            const { start, end } = pending;
            pending = null;
            element.focus({ preventScroll: true });
            if (element instanceof HTMLInputElement && start !== null && end !== null) {
                try {
                    element.setSelectionRange(start, end);
                } catch {
                    // type=search supports selection in modern browsers; ignore if not.
                }
            }
        }
        return () => {
            const current = ref.current;
            if (current && document.activeElement === current) {
                pending = {
                    id,
                    start: current instanceof HTMLInputElement ? current.selectionStart : null,
                    end: current instanceof HTMLInputElement ? current.selectionEnd : null,
                    at: Date.now(),
                };
            }
        };
    }, [id, ref]);
}
