export type QueryValue = string | number | null | undefined;

/**
 * Builds a link with query parameters.
 * Empty values are skipped, so the URL only contains the filters that are really set.
 */
export function buildHref(path: string, params: Record<string, QueryValue>): string {
    const search = new URLSearchParams();

    for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null || value === "") continue;
        search.set(key, String(value));
    }

    const query = search.toString();
    return query ? `${path}?${query}` : path;
}

/**
 * Returns the URL only when it is a web link (http or https), otherwise null.
 * Links come from the backend, so they must never produce "javascript:" or similar links.
 */
export function getSafeExternalUrl(url: string | null | undefined): string | null {
    if (!url) return null;

    try {
        const parsed = new URL(url);
        return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
    } catch {
        return null;
    }
}
