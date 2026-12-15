// Helpers for reading URL search parameters safely.
// Values come from the user, so they are always validated before use.

export type SearchParams = Record<string, string | string[] | undefined>;

/** First non-empty value of a parameter, trimmed. Returns undefined when missing or blank. */
export function firstParam(value: string | string[] | undefined): string | undefined {
    const raw = Array.isArray(value) ? value[0] : value;
    const trimmed = raw?.trim();
    return trimmed ? trimmed : undefined;
}

/** Parses an integer parameter and clamps it between `min` and `max`. */
export function intParam(
    value: string | undefined,
    fallback: number,
    min: number,
    max: number,
): number {
    const parsed = Number.parseInt(value ?? "", 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(Math.max(parsed, min), max);
}
