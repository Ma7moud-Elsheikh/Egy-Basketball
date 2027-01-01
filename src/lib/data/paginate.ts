import type { Page, PageParams } from "@/types";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Cursor pagination over an in-memory list.
 * In the mock layer the cursor is just an offset. Callers must treat it as an opaque string,
 * because a real backend will return a different kind of cursor.
 */
export function paginate<T>(items: readonly T[], params: PageParams = {}): Page<T> {
    const requested =
        params.limit !== undefined && Number.isFinite(params.limit)
            ? Math.trunc(params.limit)
            : DEFAULT_LIMIT;
    const limit = Math.min(Math.max(requested, 1), MAX_LIMIT);

    const parsedCursor = Number.parseInt(params.cursor ?? "0", 10);
    const start = Number.isFinite(parsedCursor) && parsedCursor > 0 ? parsedCursor : 0;
    const end = start + limit;

    return {
        items: items.slice(start, end),
        nextCursor: end < items.length ? String(end) : null,
        total: items.length,
    };
}
