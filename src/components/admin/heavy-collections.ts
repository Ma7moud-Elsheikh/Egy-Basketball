import type { AdminCollection } from "@/lib/admin/types";

// Load state of the heavy collections (matches / participations /
// news) that the lite seed omits (Phase 3, 2027-01-01).
//
// The bug this pins down: after a screen had loaded the heavy
// collections once, a lite re-seed replaced the dataset with
// matches: [] but the "already loaded" set was never reset, so
// ensureCollections() no-opped forever and the tools screen showed
// «مفيش مباريات قادمة» over data it had simply not re-fetched. A lite
// seed now resets every heavy collection to "missing", and screens
// render loading / error / empty from this state instead of guessing
// from an empty array.

export const HEAVY_COLLECTIONS = ["matches", "participations", "news"] as const;
export type HeavyCollection = (typeof HEAVY_COLLECTIONS)[number];

export type HeavyCollectionState = "missing" | "loading" | "ready" | "error";
export type HeavyCollectionsState = Record<HeavyCollection, HeavyCollectionState>;

export function isHeavyCollection(
    collection: AdminCollection,
): collection is HeavyCollection {
    return (HEAVY_COLLECTIONS as readonly string[]).includes(collection);
}

function allHeavy(state: HeavyCollectionState): HeavyCollectionsState {
    return { matches: state, participations: state, news: state };
}

/** Before any seed arrives nothing heavy is loaded. */
export const initialHeavyState = (): HeavyCollectionsState => allHeavy("missing");

/** A lite seed carries no heavy rows: everything must be re-fetched. */
export const heavyStateAfterLiteSeed = (): HeavyCollectionsState => allHeavy("missing");

/** A full seed (or local mode) carries every heavy collection. */
export const heavyStateAfterFullSeed = (): HeavyCollectionsState => allHeavy("ready");

export function withHeavyState(
    state: HeavyCollectionsState,
    collections: readonly AdminCollection[],
    next: HeavyCollectionState,
): HeavyCollectionsState {
    const updated = { ...state };
    for (const collection of collections) {
        if (isHeavyCollection(collection)) updated[collection] = next;
    }
    return updated;
}

/** Requested collections that still need a fetch (not ready/loading). */
export function missingHeavyCollections(
    state: HeavyCollectionsState,
    requested: readonly AdminCollection[],
): AdminCollection[] {
    return requested.filter(
        (collection) =>
            !isHeavyCollection(collection) ||
            state[collection] === "missing" ||
            state[collection] === "error",
    );
}

export type ToolsViewState = "loading" | "error" | "empty" | "ready";

/**
 * What the tools (poll/share) screen shows. «مفيش مباريات قادمة»
 * (empty) is only honest after the matches actually loaded; while
 * they are missing/loading it is a loading state, and a failed load
 * is an error with a retry — never an empty list.
 */
export function toolsViewState(input: {
    mode: "database" | "local" | null;
    heavyState: HeavyCollectionsState;
    upcomingCount: number;
}): ToolsViewState {
    if (input.mode === "database") {
        const matches = input.heavyState.matches;
        const participations = input.heavyState.participations;
        if (matches === "error" || participations === "error") return "error";
        if (matches !== "ready" || participations !== "ready") return "loading";
    }
    return input.upcomingCount > 0 ? "ready" : "empty";
}

/** Scheduled matches, soonest first — what the poll tools pick from. */
export function upcomingScheduledMatches<T extends { status: string; startsAt: string }>(
    matches: readonly T[],
): T[] {
    return matches
        .filter((match) => match.status === "scheduled")
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
