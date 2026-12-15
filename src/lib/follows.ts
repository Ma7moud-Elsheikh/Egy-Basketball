// Following teams/clubs without an account (Phase 3).
// Follows live only on the visitor's device (localStorage): there is no
// backend or account system yet, and the UI says so. The pure helpers here
// are unit-tested; the React hook lives in components/following/use-follows.

export type FollowKind = "team" | "club";

export type FollowEntry = {
    kind: FollowKind;
    id: string;
    /** Display name captured when followed, so the list renders instantly. */
    name: string;
    /** Slug captured when followed, for linking back. */
    slug: string;
};

export const FOLLOWS_STORAGE_KEY = "egy-basketball:follows:v1";
export const FOLLOWS_CHANGED_EVENT = "egy-basketball:follows-changed";

function isFollowEntry(value: unknown): value is FollowEntry {
    if (typeof value !== "object" || value === null) return false;
    const entry = value as Record<string, unknown>;
    return (
        (entry.kind === "team" || entry.kind === "club") &&
        typeof entry.id === "string" &&
        entry.id.length > 0 &&
        typeof entry.name === "string" &&
        typeof entry.slug === "string"
    );
}

/** Parses the stored JSON. Anything malformed degrades to an empty list. */
export function parseFollows(raw: string | null): FollowEntry[] {
    if (!raw) return [];
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        const seen = new Set<string>();
        return parsed.filter((item): item is FollowEntry => {
            if (!isFollowEntry(item)) return false;
            const key = `${item.kind}:${item.id}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    } catch {
        return [];
    }
}

export function isFollowing(
    follows: readonly FollowEntry[],
    kind: FollowKind,
    id: string,
): boolean {
    return follows.some((entry) => entry.kind === kind && entry.id === id);
}

/** Adds the entry when absent, removes it when present. Returns a new list. */
export function toggleFollow(
    follows: readonly FollowEntry[],
    entry: FollowEntry,
): FollowEntry[] {
    return isFollowing(follows, entry.kind, entry.id)
        ? follows.filter((item) => !(item.kind === entry.kind && item.id === entry.id))
        : [...follows, entry];
}

export function readFollows(): FollowEntry[] {
    try {
        return parseFollows(window.localStorage.getItem(FOLLOWS_STORAGE_KEY));
    } catch {
        return [];
    }
}

export function writeFollows(follows: readonly FollowEntry[]): void {
    try {
        window.localStorage.setItem(FOLLOWS_STORAGE_KEY, JSON.stringify(follows));
        window.dispatchEvent(new Event(FOLLOWS_CHANGED_EVENT));
    } catch {
        // Storage can be unavailable (private mode); following just won't persist.
    }
}
