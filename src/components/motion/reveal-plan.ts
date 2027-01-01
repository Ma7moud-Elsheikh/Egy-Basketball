// Pure decisions behind useReveal, unit-tested without a DOM.
//
// Phase 4 (2026-12-31 review): cards already on screen were hidden first
// and only shown when the container crossed a -12% root margin, with a
// stagger delay growing to ~1.14s for the 12th card — content sat
// invisible until the visitor scrolled. Now anything inside or above the
// viewport is never hidden, the total stagger delay is capped, and a
// safety timer reveals everything even if the observer never fires.

/** Hard cap on the stagger delay of any one card, in seconds. */
export const REVEAL_MAX_DELAY_SECONDS = 0.3;

/** Safety net: everything is shown after this long, observer or not. */
export const REVEAL_SAFETY_MS = 1200;

/**
 * True when the element is already inside the viewport or above it
 * (scrolled past): it must be shown immediately, never hidden first.
 * Only elements fully below the fold wait for the observer.
 */
export function isInOrAboveViewport(
    rect: { top: number; bottom: number },
    viewportHeight: number,
): boolean {
    return rect.top < viewportHeight;
}

/** Delay before card `index` animates; the whole stagger fits in the cap. */
export function revealDelaySeconds(index: number, baseDelay: number, stagger: number): number {
    return Math.min(baseDelay + index * stagger, Math.max(baseDelay, REVEAL_MAX_DELAY_SECONDS));
}
