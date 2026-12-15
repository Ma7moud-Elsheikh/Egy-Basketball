import type { Gender, ID, ISODate } from "./common";
import type { CompetitionScope } from "./competition";
import type { MatchStatus } from "./match";
import type { PlayerPosition } from "./team";

// Filter parameters accepted by the list functions in "@/lib/data".
// A real backend must support the same filters.
// Every filter is optional, and filters combine with AND.
// `query` is free text: implementations must normalize Arabic text (see src/lib/text.ts).

export type MatchFilters = {
    status?: readonly MatchStatus[];
    competitionId?: ID;
    seasonId?: ID;
    groupId?: ID;
    /** Matches where the team plays at home or away. */
    teamId?: ID;
    venueId?: ID;
    /** A single Cairo calendar day, "YYYY-MM-DD". */
    date?: ISODate;
    /** Inclusive Cairo calendar day range. */
    from?: ISODate;
    to?: ISODate;
    query?: string;
    /** Sort by start time. Defaults to "asc" (oldest first). */
    order?: "asc" | "desc";
};

export type CompetitionFilters = {
    scope?: CompetitionScope;
    gender?: Gender;
    ageGroupCode?: string;
    governorateId?: ID;
    query?: string;
};

export type TeamFilters = {
    clubId?: ID;
    /** Country of foreign teams; Egyptian teams have a null country. */
    country?: string;
    competitionId?: ID;
    seasonId?: ID;
    groupId?: ID;
    query?: string;
};

export type PlayerFilters = {
    teamId?: ID;
    seasonId?: ID;
    position?: PlayerPosition;
    query?: string;
};

export type CoachFilters = {
    teamId?: ID;
    seasonId?: ID;
    query?: string;
};

export type VenueFilters = {
    governorateId?: ID;
    query?: string;
};

export type NewsFilters = {
    categoryId?: ID;
    competitionId?: ID;
    clubId?: ID;
    teamId?: ID;
    query?: string;
};
