// Server-side search/sort/pagination for the heavy dashboard lists
// (Stage 4, growth ×10). Pure parsing + whitelist so the route, the
// Drizzle adapter and the in-memory fallback all enforce the same
// contract: only known collections, filter fields and sort fields ever
// reach SQL, page size is capped, and search text is length-bounded.

import type { AdminCollection } from "./types";

export const ADMIN_LIST_COLLECTIONS = [
    "matches",
    "teams",
    "clubs",
    "venues",
    "news",
    "participations",
] as const;

export type AdminListCollection = (typeof ADMIN_LIST_COLLECTIONS)[number];

export type AdminListQuery = {
    collection: AdminListCollection;
    q: string;
    page: number;
    pageSize: number;
    sort: string;
    dir: "asc" | "desc";
    filters: Record<string, string>;
};

/** Equality filter fields allowed per collection (row column names). */
export const LIST_FILTER_FIELDS: Record<AdminListCollection, readonly string[]> = {
    matches: ["status", "groupId", "homeTeamId", "awayTeamId"],
    teams: ["clubId"],
    clubs: ["governorateId"],
    venues: ["governorateId"],
    news: ["categoryId", "competitionId", "clubId", "teamId"],
    participations: ["groupId", "teamId"],
};

/**
 * Virtual filters resolved by joins in the adapter (matches by
 * competition). Kept separate so they never become raw column names.
 */
export const LIST_VIRTUAL_FILTERS: Record<AdminListCollection, readonly string[]> = {
    matches: ["competitionId"],
    teams: [],
    clubs: [],
    venues: [],
    news: [],
    participations: [],
};

/** Sort fields allowed per collection, with the default first. */
export const LIST_SORT_FIELDS: Record<AdminListCollection, readonly string[]> = {
    matches: ["startsAt", "round"],
    teams: ["name"],
    clubs: ["name"],
    venues: ["name"],
    news: ["publishedAt", "title"],
    participations: ["groupId"],
};

const DEFAULT_DIR: Record<AdminListCollection, "asc" | "desc"> = {
    matches: "desc",
    teams: "asc",
    clubs: "asc",
    venues: "asc",
    news: "desc",
    participations: "asc",
};

export const MAX_LIST_PAGE_SIZE = 100;

export function parseAdminListQuery(
    params: URLSearchParams,
): { ok: true; query: AdminListQuery } | { ok: false; error: string } {
    const collection = params.get("collection") ?? "";
    if (!(ADMIN_LIST_COLLECTIONS as readonly string[]).includes(collection)) {
        return { ok: false, error: "مجموعة غير معروفة." };
    }
    const typed = collection as AdminListCollection;

    const pageRaw = Number.parseInt(params.get("page") ?? "1", 10);
    const page = Number.isFinite(pageRaw) ? Math.min(Math.max(pageRaw, 1), 100_000) : 1;
    const sizeRaw = Number.parseInt(params.get("pageSize") ?? "20", 10);
    const pageSize = Number.isFinite(sizeRaw)
        ? Math.min(Math.max(sizeRaw, 1), MAX_LIST_PAGE_SIZE)
        : 20;

    const sortParam = params.get("sort") ?? "";
    const sort = LIST_SORT_FIELDS[typed].includes(sortParam)
        ? sortParam
        : LIST_SORT_FIELDS[typed][0];
    const dirParam = params.get("dir");
    const dir = dirParam === "asc" || dirParam === "desc" ? dirParam : DEFAULT_DIR[typed];

    const filters: Record<string, string> = {};
    for (const field of [...LIST_FILTER_FIELDS[typed], ...LIST_VIRTUAL_FILTERS[typed]]) {
        const value = params.get(field)?.trim();
        if (value) filters[field] = value.slice(0, 200);
    }

    return {
        ok: true,
        query: {
            collection: typed,
            q: (params.get("q") ?? "").trim().slice(0, 200),
            page,
            pageSize,
            sort,
            dir,
            filters,
        },
    };
}

/** Arabic-insensitive-enough normalization, mirroring the client search. */
export function normalizeListSearch(value: string): string {
    return value
        .toLowerCase()
        .replace(/[ً-ٰٟ]/g, "")
        .replace(/[إأآا]/g, "ا")
        .replace(/ة/g, "ه")
        .replace(/ى/g, "ي")
        .trim();
}

/**
 * In-memory application of the same query (local-overlay mode and the
 * fallback when an adapter has no paged query). `searchText` supplies
 * the haystack per entity so matches can search team/competition names
 * exactly like the old client filter did.
 */
export function applyAdminListQuery<T extends Record<string, unknown>>(
    items: readonly T[],
    query: AdminListQuery,
    searchText: (item: T) => string,
    virtualFilter?: (item: T, field: string, value: string) => boolean,
): { items: T[]; total: number } {
    const needle = normalizeListSearch(query.q);
    const filtered = items.filter((item) => {
        for (const [field, value] of Object.entries(query.filters)) {
            if (LIST_VIRTUAL_FILTERS[query.collection].includes(field)) {
                if (virtualFilter && !virtualFilter(item, field, value)) return false;
            } else if (String(item[field] ?? "") !== value) {
                return false;
            }
        }
        if (needle && !normalizeListSearch(searchText(item)).includes(needle)) return false;
        return true;
    });
    const direction = query.dir === "asc" ? 1 : -1;
    const sorted = [...filtered].sort((a, b) => {
        const left = a[query.sort];
        const right = b[query.sort];
        if (typeof left === "number" && typeof right === "number") {
            return (left - right) * direction;
        }
        return String(left ?? "").localeCompare(String(right ?? ""), "ar") * direction;
    });
    const start = (query.page - 1) * query.pageSize;
    return { items: sorted.slice(start, start + query.pageSize), total: sorted.length };
}

export function isAdminListCollection(value: AdminCollection): value is AdminListCollection {
    return (ADMIN_LIST_COLLECTIONS as readonly string[]).includes(value);
}
