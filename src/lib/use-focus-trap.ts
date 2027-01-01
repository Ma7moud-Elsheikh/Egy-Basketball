"use client";

import { useEffect, type RefObject } from "react";

// Focus trap for open menus/panels (Stage 4 a11y): while active, Tab and
// Shift+Tab cycle inside the container instead of escaping into the page
// behind it, and Escape closes via onEscape. The caller returns focus to
// the toggle button on close.
export function useFocusTrap(
    containerRef: RefObject<HTMLElement | null>,
    active: boolean,
    onEscape: () => void,
): void {
    useEffect(() => {
        if (!active) return;
        const container = containerRef.current;
        if (!container) return;

        function onKeyDown(event: KeyboardEvent) {
            if (event.key === "Escape") {
                event.preventDefault();
                onEscape();
                return;
            }
            if (event.key !== "Tab" || !container) return;
            const focusables = Array.from(
                container.querySelectorAll<HTMLElement>(
                    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
                ),
            ).filter((element) => element.offsetParent !== null);
            if (focusables.length === 0) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            const current = document.activeElement as HTMLElement | null;
            if (event.shiftKey && (current === first || !container.contains(current))) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && (current === last || !container.contains(current))) {
                event.preventDefault();
                first.focus();
            }
        }

        document.addEventListener("keydown", onKeyDown, true);
        return () => document.removeEventListener("keydown", onKeyDown, true);
    }, [containerRef, active, onEscape]);
}
