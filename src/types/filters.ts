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
    /** Matches where any of these teams plays (club page, following page). */
    teamIds?: readonly ID[];
    /** Competition gender. */
    gender?: Gender;
    /** Competition scope: regional, national or international. */
    scope?: CompetitionScope;
    /** Age-group code (e.g. "u18"), or "senior" for competitions without one. */
    ageGroupCode?: string;
    venueId?: ID;
    /** Displayed venue name (record name or the match's own venue text):
     * most imported matches carry the venue as text with no venueId, so
     * filtering by id alone would miss them. */
    venueName?: string;
    /** Exclude scheduled matches whose kick-off time already passed
     * (awaiting result, not upcoming). Date-only matches stay. */
    notStartedYet?: boolean;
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

export type ClubFilters = {
    governorateId?: ID;
    /** Region as displayed on the club card (region label or governorate
     * name, e.g. «كفر الشيخ» / «الدقهلية ودمياط»), or the unknown-region
     * sentinel exported by the data layer. Card regions are not all
     * governorates, so the clubs filter cannot be governorate ids only. */
    regionLabel?: string;
    /** Only clubs that field at least one team. */
    withTeams?: boolean;
    query?: string;
};

export type NewsFilters = {
    categoryId?: ID;
    competitionId?: ID;
    clubId?: ID;
    teamId?: ID;
    query?: string;
};
