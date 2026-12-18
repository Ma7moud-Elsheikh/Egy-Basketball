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

export type SearchField = {
    text: string | null | undefined;
    /** Relative importance: a name match must outrank a passing mention. */
    weight: number;
};

/**
 * Relevance of one record to a query, or null when it does not match at all.
 * Exact name > name prefix > word prefix > substring > all query tokens
 * present (in any order). This is what keeps search honest: searching
 * "الأهلي" ranks the club itself above "البنك الأهلي", and a two-word query
 * no longer needs the words glued together in one field. Fields are
 * weighted, so a team-name match outranks a competition-name mention and a
 * news title outranks its body.
 */
export function scoreQuery(
    query: string | undefined,
    fields: readonly SearchField[],
): number | null {
    const needle = query ? normalizeSearchText(query) : "";
    if (needle === "") return 0;
    const tokens = needle.split(" ").filter(Boolean);

    let best: number | null = null;
    const consider = (score: number) => {
        if (best === null || score > best) best = score;
    };

    for (const field of fields) {
        if (!field.text) continue;
        const haystack = normalizeSearchText(field.text);
        if (haystack === needle) consider(100 * field.weight);
        else if (haystack.startsWith(needle)) consider(80 * field.weight);
        else if (haystack.split(" ").some((word) => word.startsWith(needle))) {
            consider(60 * field.weight);
        } else if (haystack.includes(needle)) consider(40 * field.weight);
    }
    if (best !== null) return best;

    // Multi-token fallback: every token must appear somewhere across fields.
    if (tokens.length > 1) {
        const joined = fields
            .map((field) => (field.text ? normalizeSearchText(field.text) : ""))
            .join(" ");
        if (tokens.every((token) => joined.includes(token))) {
            const weight = Math.max(...fields.map((field) => field.weight), 1);
            return 25 * weight;
        }
    }
    return null;
}

/** Sorts scored records best-first, breaking ties by Arabic name order. */
export function byScoreThenName<T extends { score: number; name: string }>(a: T, b: T): number {
    return b.score - a.score || compareNames(a.name, b.name);
}
