import type {
    ClubFilters,
    CoachFilters,
    CoachProfile,
    ClubView,
    CoachView,
    ID,
    Page,
    PageParams,
    PlayerFilters,
    PlayerProfile,
    PlayerView,
    Team,
    TeamFilters,
    TeamParticipation,
    TeamParticipationView,
    TeamView,
} from "@/types";
import { dedupeClubs, dedupeTeams } from "./dedupe";
import { paginate } from "./paginate";
import { byScoreThenName, compareNames, includesQuery, scoreQuery } from "./query";
import { getStore, type Store } from "./store";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getParticipationContext(store: Store, participation: TeamParticipation) {
    const { competitionById, groupById, must, seasonById, stageById } = store;
    const group = must(groupById, participation.groupId, "group");
    const stage = must(stageById, group.stageId, "stage");
    const season = must(seasonById, stage.seasonId, "season");
    const competition = must(competitionById, season.competitionId, "competition");
    return { group, stage, season, competition };
}

/** The season shown by default for a team: its current season, else its newest one. */
function getDefaultSeasonId(store: Store, teamId: ID): ID | null {
    const teamSeasons = (store.participationsByTeamId.get(teamId) ?? []).map(
        (participation) => getParticipationContext(store, participation).season,
    );

    if (teamSeasons.length === 0) return null;

    const current = teamSeasons.find((season) => season.isCurrent);
    if (current) return current.id;

    return [...teamSeasons].sort((a, b) => b.label.localeCompare(a.label))[0].id;
}

const byJerseyThenName = (a: PlayerView, b: PlayerView): number =>
    (a.jerseyNumber ?? 999) - (b.jerseyNumber ?? 999) || compareNames(a.fullName, b.fullName);

const bySeasonNewestFirst = <T extends { season: { label: string } }>(a: T, b: T): number =>
    b.season.label.localeCompare(a.season.label);

// ---------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------

/** Lists teams, sorted by name. Competition, season and group filters use team participations. */
export async function getTeams(
    filters: TeamFilters = {},
    page: PageParams = {},
): Promise<Page<TeamView>> {
    const store = await getStore();
    const { buildTeamView, participations, teams } = store;
    let allowedTeamIds: Set<ID> | null = null;

    if (filters.competitionId || filters.seasonId || filters.groupId) {
        allowedTeamIds = new Set(
            participations
                .filter((participation) => {
                    const context = getParticipationContext(store, participation);
                    return (
                        (!filters.groupId || context.group.id === filters.groupId) &&
                        (!filters.seasonId || context.season.id === filters.seasonId) &&
                        (!filters.competitionId || context.competition.id === filters.competitionId)
                    );
                })
                .map((participation) => participation.teamId),
        );
    }

    const candidates = teams.filter(
        (team: Team) =>
            (allowedTeamIds === null || allowedTeamIds.has(team.id)) &&
            (!filters.clubId || team.clubId === filters.clubId) &&
            (!filters.country || team.country === filters.country),
    );

    if (!filters.query) {
        const items = [...candidates].sort(
            (a, b) => compareNames(a.name, b.name) || compareNames(a.id, b.id),
        );
        // Display de-duplication before pagination (see dedupe.ts): cards
        // that would render identically are shown once; the records and
        // their pages stay untouched.
        const result = paginate(dedupeTeams(items.map(buildTeamView)), page);
        return { items: result.items, nextCursor: result.nextCursor, total: result.total };
    }

    // Ranked search: exact/prefix name matches first; the competition
    // context is searchable too ("الأهلي تحت 16") and breaks ties between
    // same-named records instead of hiding them.
    const scored = candidates
        .map(buildTeamView)
        .map((team) => ({
            team,
            name: team.name,
            score:
                scoreQuery(filters.query, [
                    { text: team.name, weight: 3 },
                    { text: team.shortName, weight: 2 },
                    { text: team.nameEn, weight: 2 },
                    { text: team.club?.name, weight: 1 },
                    { text: team.contextLabel, weight: 1 },
                ]) ?? -1,
        }))
        .filter((entry) => entry.score >= 0)
        .sort(
            (a, b) =>
                byScoreThenName(a, b) ||
                // A record with no participations has no context label and
                // tells the visitor nothing; at equal score it ranks below
                // every same-named squad that does (batch 6: canonical
                // «الأهلي» spelling made such a record an exact match).
                Number(b.team.contextLabel !== null) - Number(a.team.contextLabel !== null) ||
                compareNames(a.team.contextLabel ?? "", b.team.contextLabel ?? ""),
        );

    const ranked = dedupeTeams(scored.map((entry) => entry.team));
    const result = paginate(ranked, page);
    return { items: result.items, nextCursor: result.nextCursor, total: result.total };
}

export async function getTeamBySlug(slug: string): Promise<TeamView | null> {
    const { buildTeamView, teams } = await getStore();
    const team = teams.find((item) => item.slug === slug);
    return team ? buildTeamView(team) : null;
}

const SCOPE_RANK = { international: 0, national: 1, regional: 2 } as const;

/**
 * One entry per competition+season, most important first (batch 6).
 *
 * A team record can carry many participations in the SAME competition and
 * season — one per stage (preliminary, league, quarter-final, final...).
 * Al Ahly's senior men had 6 such rows in دوري المرتبط رجال, so the team
 * header repeated the competition 6 times and the snapshot/standings
 * sections showed near-duplicate tables; worse, the old alphabetical order
 * put a U14 girls' finals competition first for the senior men. So:
 * - duplicates collapse to ONE representative entry per competition+season:
 *   the non-knockout stage where the team actually played the most counted
 *   matches (its real table), then the later stage;
 * - entries order by current season, then newest season, then senior
 *   before youth, wider scope first, most played, then name — never by
 *   name alone. The first entry is the team's main competition, which is
 *   what the snapshot describes.
 */
export function dedupeAndRankParticipations(
    items: readonly TeamParticipationView[],
    playedByGroupId: ReadonlyMap<ID, number>,
): TeamParticipationView[] {
    const played = (item: TeamParticipationView) => playedByGroupId.get(item.group.id) ?? 0;
    const representativeRank = (a: TeamParticipationView, b: TeamParticipationView) =>
        Number(a.stage.type === "knockout") - Number(b.stage.type === "knockout") ||
        played(b) - played(a) ||
        b.stage.order - a.stage.order ||
        a.group.order - b.group.order;

    const byCompetitionSeason = new Map<string, TeamParticipationView>();
    for (const item of items) {
        const key = `${item.competition.id}|${item.season.id}`;
        const current = byCompetitionSeason.get(key);
        if (!current || representativeRank(item, current) < 0) {
            byCompetitionSeason.set(key, item);
        }
    }

    return [...byCompetitionSeason.values()].sort(
        (a, b) =>
            Number(b.season.isCurrent) - Number(a.season.isCurrent) ||
            b.season.label.localeCompare(a.season.label) ||
            Number(a.competition.ageGroup !== null) - Number(b.competition.ageGroup !== null) ||
            SCOPE_RANK[a.competition.scope] - SCOPE_RANK[b.competition.scope] ||
            played(b) - played(a) ||
            compareNames(a.competition.name, b.competition.name),
    );
}

/**
 * Competition entries of a team, one per competition+season, most important
 * first (see dedupeAndRankParticipations). A team can play in several
 * competitions and seasons; its stages inside one competition are one entry.
 */
export async function getTeamParticipations(teamId: ID): Promise<TeamParticipationView[]> {
    const store = await getStore();
    const { loadMatchesByGroupId, participationsByTeamId } = store;
    const items = (participationsByTeamId.get(teamId) ?? []).map(
        (participation): TeamParticipationView => {
            const { competition, season, stage, group } = getParticipationContext(
                store,
                participation,
            );
            return { id: participation.id, competition, season, stage, group };
        },
    );
    if (items.length === 0) return [];

    // Counted matches the team played in each of its groups: the stage with
    // the real table wins as the competition's representative.
    const matchesByGroupId = await loadMatchesByGroupId();
    const playedByGroupId = new Map<ID, number>();
    for (const item of items) {
        const played = (matchesByGroupId.get(item.group.id) ?? []).filter(
            (match) =>
                (match.homeTeamId === teamId || match.awayTeamId === teamId) &&
                (match.status === "finished" ||
                    match.status === "forfeit" ||
                    match.status === "awarded") &&
                match.homeScore !== null &&
                match.awayScore !== null,
        ).length;
        playedByGroupId.set(item.group.id, played);
    }

    return dedupeAndRankParticipations(items, playedByGroupId);
}

/** Public players of a team in one season (default: the team's current or newest season). */
export async function getTeamRoster(teamId: ID, seasonId?: ID): Promise<PlayerView[]> {
    const store = await getStore();
    const { buildPlayerView, publicRoster } = store;
    const season = seasonId ?? getDefaultSeasonId(store, teamId);
    if (!season) return [];

    return publicRoster
        .filter((entry) => entry.teamId === teamId && entry.seasonId === season)
        .map(buildPlayerView)
        .sort(byJerseyThenName);
}

/** Coaches of a team in one season (default: the team's current or newest season). */
export async function getTeamCoaches(teamId: ID, seasonId?: ID): Promise<CoachView[]> {
    const store = await getStore();
    const { buildCoachView, coachAssignments } = store;
    const season = seasonId ?? getDefaultSeasonId(store, teamId);
    if (!season) return [];

    return coachAssignments
        .filter((assignment) => assignment.teamId === teamId && assignment.seasonId === season)
        .map(buildCoachView)
        .sort(
            (a, b) =>
                Number(b.role === "head") - Number(a.role === "head") ||
                compareNames(a.fullName, b.fullName),
        );
}

// ---------------------------------------------------------------------------
// Players (public only)
// ---------------------------------------------------------------------------

/** Lists public players, one row per team and season, sorted by name. */
export async function getPlayers(
    filters: PlayerFilters = {},
    page: PageParams = {},
): Promise<Page<PlayerView>> {
    const { buildPlayerView, publicRoster } = await getStore();
    const items = publicRoster
        .filter(
            (entry) =>
                (!filters.teamId || entry.teamId === filters.teamId) &&
                (!filters.seasonId || entry.seasonId === filters.seasonId) &&
                (!filters.position || entry.position === filters.position),
        )
        .map(buildPlayerView)
        .filter((player) => includesQuery(filters.query, player.fullName, player.team.name))
        .sort((a, b) => compareNames(a.fullName, b.fullName));

    return paginate(items, page);
}

/** A public player across seasons. Returns null for unknown AND for non-public players. */
export async function getPlayerProfile(personId: ID): Promise<PlayerProfile | null> {
    const { buildPlayerView, publicRoster } = await getStore();
    const entries = publicRoster
        .filter((entry) => entry.personId === personId)
        .map(buildPlayerView)
        .sort(bySeasonNewestFirst);

    if (entries.length === 0) return null;

    return { personId, fullName: entries[0].fullName, entries };
}

// ---------------------------------------------------------------------------
// Coaches
// ---------------------------------------------------------------------------

/** Lists coach assignments, one row per team and season, sorted by name. */
export async function getCoaches(
    filters: CoachFilters = {},
    page: PageParams = {},
): Promise<Page<CoachView>> {
    const { buildCoachView, coachAssignments } = await getStore();
    const items = coachAssignments
        .filter(
            (assignment) =>
                (!filters.teamId || assignment.teamId === filters.teamId) &&
                (!filters.seasonId || assignment.seasonId === filters.seasonId),
        )
        .map(buildCoachView)
        .filter((coach) => includesQuery(filters.query, coach.fullName, coach.team.name))
        .sort((a, b) => compareNames(a.fullName, b.fullName));

    return paginate(items, page);
}

export async function getCoachProfile(personId: ID): Promise<CoachProfile | null> {
    const { buildCoachView, coachAssignments } = await getStore();
    const assignments = coachAssignments
        .filter((assignment) => assignment.personId === personId)
        .map(buildCoachView)
        .sort(bySeasonNewestFirst);

    if (assignments.length === 0) return null;

    return { personId, fullName: assignments[0].fullName, assignments };
}

/**
 * Every team that actually has public players (or coaches), for the
 * filter dropdowns — Stage 4 fix: the views used getTeams({limit:100}),
 * silently offering only the first 100 of ~1,783 teams. Options are
 * restricted to teams with data, so the list stays relevant and far
 * smaller than the full team table, and it is complete by construction.
 */
export async function getTeamFilterOptions(
    kind: "players" | "coaches",
): Promise<{ value: ID; label: string }[]> {
    const store = await getStore();
    const teamIds = new Set(
        (kind === "players" ? store.publicRoster : store.coachAssignments).map(
            (entry) => entry.teamId,
        ),
    );
    return store.teams
        .filter((team) => teamIds.has(team.id))
        .map((team) => ({ value: team.id, label: team.name }))
        .sort((a, b) => compareNames(a.label, b.label));
}

// ---------------------------------------------------------------------------
// Clubs
// ---------------------------------------------------------------------------

/** Filter value for clubs whose region is not recorded («غير محدد»). */
export const UNKNOWN_CLUB_REGION = "__unknown__";

type ClubRegionFields = { regionLabel: string | null; governorateId: ID | null };

/** The region a club card leads with: its region label, else its governorate. */
function displayedClubRegion(
    club: ClubRegionFields,
    governorateById: ReadonlyMap<ID, { name: string }>,
): string | null {
    return (
        club.regionLabel ??
        (club.governorateId ? (governorateById.get(club.governorateId)?.name ?? null) : null)
    );
}

/**
 * Does the club belong to a filter region? The card can show both a region
 * label («الدقهلية ودمياط») and its governorate («الدقهلية»), so either
 * visible name matches; the unknown sentinel matches clubs with neither.
 */
function clubMatchesRegion(
    club: ClubRegionFields,
    region: string,
    governorateById: ReadonlyMap<ID, { name: string }>,
): boolean {
    if (region === UNKNOWN_CLUB_REGION) return displayedClubRegion(club, governorateById) === null;
    const governorateName = club.governorateId
        ? governorateById.get(club.governorateId)?.name
        : undefined;
    return club.regionLabel === region || governorateName === region;
}

export type ClubRegionDistribution = {
    /** One entry per displayed region, sorted by name. `count` partitions
     * the displayed clubs (sums with `unknownCount` to `total`);
     * `filterCount` is how many displayed clubs the region filter returns. */
    regions: { label: string; count: number; filterCount: number }[];
    /** Displayed clubs with no recorded region («غير محدد»). */
    unknownCount: number;
    /** Displayed clubs in total — the same de-duplicated list getClubs pages. */
    total: number;
};

/**
 * Region distribution of ALL displayed clubs (never just the current
 * page), for the clubs filter options and the zones summary. Built from
 * the same de-duplicated card list as getClubs, so the distribution sums
 * to the clubs list total. Card regions include non-governorate labels
 * («كفر الشيخ», «الدقهلية ودمياط», «أولمبياد الجامعات المصرية»…) that a
 * governorate-only filter used to miss.
 */
export async function getClubRegions(): Promise<ClubRegionDistribution> {
    const { governorateById } = await getStore();
    const displayed = await getDisplayedClubs();
    const counts = new Map<string, number>();
    let unknownCount = 0;
    for (const club of displayed) {
        const region = displayedClubRegion(club, governorateById);
        if (region === null) unknownCount += 1;
        else counts.set(region, (counts.get(region) ?? 0) + 1);
    }
    const regions = [...counts.entries()]
        .map(([label, count]) => ({
            label,
            count,
            filterCount: displayed.filter((club) => clubMatchesRegion(club, label, governorateById))
                .length,
        }))
        .sort((a, b) => compareNames(a.label, b.label));
    return { regions, unknownCount, total: displayed.length };
}

/** Every governorate in the dataset, sorted by name (club/competition filters). */
export async function getGovernorates() {
    const { governorates } = await getStore();
    return [...governorates].sort((a, b) => compareNames(a.name, b.name));
}

/**
 * Lists clubs with their governorate and all their teams, sorted by name.
 * Paginated: the imported dataset has 444 clubs, so list pages must page.
 * Clubs are never merged here — the identity-merge candidates documented
 * in docs/migration stay separate records until a human decides. Only
 * cards that would render indistinguishable are shown once (dedupe.ts).
 */
/**
 * The displayed club cards: recorded clubs, search-scored, sorted and
 * display-de-duplicated. ONE pipeline behind getClubs and
 * getClubRegions, so filter counts, the region distribution and the
 * paginated list total can never disagree.
 */
async function getDisplayedClubs(
    filters: Pick<ClubFilters, "query" | "withTeams"> = {},
): Promise<ClubView[]> {
    const { buildClubView, clubs } = await getStore();
    const items = clubs
        // Nameless source records never appear as blank cards; their pages
        // stay reachable by URL with a fallback label.
        .filter((club) => club.nameIsRecorded)
        .map(buildClubView)
        .filter((club) => !filters.withTeams || club.teams.length > 0)
        .map((club) => ({
            club,
            name: club.name,
            score:
                scoreQuery(filters.query, [
                    { text: club.name, weight: 3 },
                    { text: club.nameEn, weight: 2 },
                    { text: club.regionLabel, weight: 1 },
                    { text: club.city, weight: 1 },
                    { text: club.governorate?.name, weight: 1 },
                ]) ?? -1,
        }))
        .filter((entry) => entry.score >= 0)
        .sort(
            (a, b) =>
                byScoreThenName(a, b) ||
                compareNames(a.club.regionLabel ?? "", b.club.regionLabel ?? "") ||
                b.club.teams.length - a.club.teams.length,
        )
        .map((entry) => entry.club);
    return dedupeClubs(items);
}

export async function getClubs(
    filters: ClubFilters = {},
    page: PageParams = {},
): Promise<Page<ClubView>> {
    const { governorateById } = await getStore();
    const displayed = await getDisplayedClubs(filters);
    // Governorate/region filtering runs on the displayed cards, so a
    // region's result total equals its count in getClubRegions.
    const items = displayed.filter(
        (club) =>
            (!filters.governorateId || club.governorateId === filters.governorateId) &&
            (!filters.regionLabel || clubMatchesRegion(club, filters.regionLabel, governorateById)),
    );
    return paginate(items, page);
}

export async function getClubBySlug(slug: string): Promise<ClubView | null> {
    const { buildClubView, clubs } = await getStore();
    const club = clubs.find((item) => item.slug === slug);
    return club ? buildClubView(club) : null;
}

/** Every team a club fields (senior, age groups, A/B/C squads), sorted by name. */
export async function getClubTeams(clubId: ID): Promise<TeamView[]> {
    const { buildTeamView, clubById, teams } = await getStore();
    if (!clubById.has(clubId)) return [];
    return teams
        .filter((team) => team.clubId === clubId)
        .map(buildTeamView)
        .sort((a, b) => compareNames(a.name, b.name));
}

/**
 * Team ids for a set of followed team/club slugs («متابعاتي» page), in
 * ONE pass over the in-memory dataset. The following API used to page
 * through getTeams({ limit: 500 }) — but paginate() caps pages at 100,
 * so resolving up to 50 slugs walked the whole 1,783-team list in up
 * to 18 calls, each rebuilding and sorting every team view. Slugs are
 * unique per collection in the adapted dataset, so a Set lookup per
 * record is exact; unknown slugs simply contribute nothing.
 */
export async function resolveFollowedTeamIds(
    teamSlugs: readonly string[],
    clubSlugs: readonly string[],
): Promise<ID[]> {
    if (teamSlugs.length === 0 && clubSlugs.length === 0) return [];
    const { clubs, teams } = await getStore();
    const wantedTeams = new Set(teamSlugs);
    const wantedClubs = new Set(clubSlugs);
    const followedClubIds = new Set<ID>();
    for (const club of clubs) {
        if (wantedClubs.has(club.slug)) followedClubIds.add(club.id);
    }
    const ids: ID[] = [];
    for (const team of teams) {
        if (
            wantedTeams.has(team.slug) ||
            (team.clubId !== null && followedClubIds.has(team.clubId))
        ) {
            ids.push(team.id);
        }
    }
    return ids;
}
