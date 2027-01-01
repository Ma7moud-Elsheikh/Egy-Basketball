// Shared primitives used across all domain types.

/** Opaque unique identifier (for example a UUID). Never parse or build it on the client. */
export type ID = string;

/** Calendar date in the form "YYYY-MM-DD". */
export type ISODate = string;

/**
 * An instant in ISO 8601 with a UTC offset, e.g. "2026-11-02T18:30:00+02:00".
 * Always display it in the Africa/Cairo time zone.
 */
export type ISODateTime = string;

export const GENDERS = ["female", "male"] as const;
export type Gender = (typeof GENDERS)[number];

/** Cursor pagination input shared by every list function. */
export type PageParams = {
    limit?: number;
    cursor?: string;
};

/** Cursor pagination output. `nextCursor` is null on the last page. */
export type Page<T> = {
    items: T[];
    nextCursor: string | null;
    /** Total items matching the filters, across every page (for «الصفحة X من Y»). */
    total: number;
};
