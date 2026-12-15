import { normalizeSearchText } from "@/lib/text";

/**
 * True when no query is given, or when any of the fields contains the query.
 * Both sides are normalized, so Arabic spelling variants still match.
 */
export function includesQuery(
    query: string | undefined,
    ...fields: ReadonlyArray<string | null | undefined>
): boolean {
    const needle = query ? normalizeSearchText(query) : "";
    if (needle === "") return true;

    return fields.some(
        (field) =>
            field !== null && field !== undefined && normalizeSearchText(field).includes(needle),
    );
}

/** Arabic-aware name comparison where "فريق 2" sorts before "فريق 10". */
export function compareNames(a: string, b: string): number {
    return a.localeCompare(b, "ar", { numeric: true });
}
