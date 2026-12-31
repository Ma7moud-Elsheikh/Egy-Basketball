import { getCairoDateKey, getNow } from "@/lib/time";
import type {
    ID,
    MatchStatus,
    MatchView,
    Page,
    PageParams,
    VenueFilters,
    VenueView,
} from "@/types";
import { paginate } from "./paginate";
import { compareNames, includesQuery } from "./query";
import { getStore } from "./store";

/**
 * Every venue matching the filters, sorted by name, with no page cap.
 * The imported dataset has 108 venues — more than the 100-item page cap —
 * so filter option lists and the venues page's load-more must use this,
 * otherwise the last venues can never be shown or selected
 * (2026-12-25 live-review defect).
 */
export async function getAllVenues(filters: VenueFilters = {}): Promise<VenueView[]> {
    const { buildVenueView, venues } = await getStore();
    return venues
        .filter((venue) => !filters.governorateId || venue.governorateId === filters.governorateId)
        .map(buildVenueView)
        .filter((venue) =>
            includesQuery(filters.query, venue.name, venue.address, venue.area, venue.governorate.name),
        )
        .sort((a, b) => compareNames(a.name, b.name));
}

/** Lists venues, sorted by name. */
export async function getVenues(
    filters: VenueFilters = {},
    page: PageParams = {},
): Promise<Page<VenueView>> {
    return paginate(await getAllVenues(filters), page);
}

export async function getVenueBySlug(slug: string): Promise<VenueView | null> {
    const { buildVenueView, venues } = await getStore();
    const venue = venues.find((item) => item.slug === slug);
    return venue ? buildVenueView(venue) : null;
}

// ---------------------------------------------------------------------------
// Venue matches: ONE query behind both the counter and the tabs (batch 6).
// Before, VenueStats counted scheduled/live matches among the first 100
// (oldest first, any date) while the «القادمة» tab listed matches from
// today including postponed/cancelled — two definitions, two numbers.
// Now both read this summary, so the counter always equals the tab total.
// ---------------------------------------------------------------------------

/** Statuses shown in the venue's «القادمة» tab (from today, Cairo day). */
export const VENUE_UPCOMING_STATUSES: readonly MatchStatus[] = [
    "scheduled",
    "live",
    "postponed",
    "cancelled",
];

/** Statuses shown in the venue's «النتائج» tab. */
export const VENUE_RESULT_STATUSES: readonly MatchStatus[] = [
    "finished",
    "forfeit",
    "awarded",
    "appeal_pending",
];

export type VenueMatchSummary = {
    /** From today onward, soonest first — the «القادمة» tab, uncapped. */
    upcoming: MatchView[];
    /** Decided matches, most recent first — the «النتائج» tab, uncapped. */
    results: MatchView[];
    /** Past matches with no recorded result — inspectable, not just a count. */
    awaiting: MatchView[];
    counts: {
        /** Every valid match recorded at the venue. */
        total: number;
        /** Always upcoming.length, so the counter matches the tab. */
        upcoming: number;
        /** Always results.length. */
        results: number;
        /** Postponed/cancelled inside the upcoming list (a subset of it). */
        disrupted: number;
        /** Past matches with no recorded result yet (awaiting result).
         * total always equals upcoming + results + awaiting. */
        awaiting: number;
    };
};

/**
 * All matches at one venue, split upcoming/results with their counts.
 * Uncapped on purpose: counting only the first page (100, oldest first)
 * silently dropped later matches from the counter. Records with a broken
 * reference or unparseable date are skipped, exactly like getMatches.
 */
export async function getVenueMatchSummary(venueId: ID): Promise<VenueMatchSummary> {
    const { buildMatchView, groupContextById, loadMatches, teamById, venueById } =
        await getStore();
    const today = getCairoDateKey(await getNow());
    const venueMatches = (await loadMatches()).filter(
        (match) =>
            match.venueId === venueId &&
            teamById.has(match.homeTeamId) &&
            teamById.has(match.awayTeamId) &&
            groupContextById.has(match.groupId) &&
            venueById.has(venueId) &&
            Number.isFinite(Date.parse(match.startsAt)),
    );

    // loadMatches is oldest-first: upcoming keeps that order, results reverse it.
    const upcoming = venueMatches.filter(
        (match) =>
            VENUE_UPCOMING_STATUSES.includes(match.status) &&
            getCairoDateKey(match.startsAt) >= today,
    );
    const results = venueMatches
        .filter((match) => VENUE_RESULT_STATUSES.includes(match.status))
        .reverse();
    const awaiting = venueMatches.filter(
        (match) =>
            !VENUE_RESULT_STATUSES.includes(match.status) &&
            !(
                VENUE_UPCOMING_STATUSES.includes(match.status) &&
                getCairoDateKey(match.startsAt) >= today
            ),
    );

    return {
        upcoming: upcoming.map(buildMatchView),
        results: results.map(buildMatchView),
        awaiting: [...awaiting].reverse().map(buildMatchView),
        counts: {
            total: venueMatches.length,
            upcoming: upcoming.length,
            results: results.length,
            disrupted: upcoming.filter(
                (match) => match.status === "postponed" || match.status === "cancelled",
            ).length,
            awaiting: awaiting.length,
        },
    };
}
