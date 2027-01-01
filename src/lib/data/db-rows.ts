// Transform: Neon Postgres rows -> the Dataset shape the public site
// already renders (see adapter.ts). Pure and synchronous: no database,
// no Next.js, so it is unit-tested with hand-built rows.
//
// The seed (scripts/db-seed.ts) stored the RAW imported JSON, so this
// rebuilds that same raw shape and runs it through adaptImportedData.
// Every display fix the adapter applies to the local snapshot (cleaned
// names, unique team slugs, image maps, duplicate-stage drop, unlinked
// matches group, ...) therefore applies identically to database rows,
// and the site does not change just because the source switched.
//
// Rules that keep a dashboard-edited database safe to publish:
//   - soft-deleted rows never reach this module: fetchDbRows filters
//     `deletedAt is null` in SQL (and never selects the audit columns),
//     so a deleted row is neither transferred nor published;
//   - a row whose required parent is missing/deleted is dropped with
//     its dependents (a match of a deleted team, a group of a deleted
//     stage, ...), and an optional reference to a missing/deleted row
//     is nulled instead of breaking the view builders;
//   - PRIVACY: fetchDbRows already filters roster entries to isPublic
//     in SQL and only fetches persons referenced by a public roster
//     entry or a coach assignment; this module re-checks both, so only
//     public roster entries leave it and a person is included only
//     when one of those references them. Non-public players (many are
//     minors) are not in the Dataset at all, so nothing downstream can
//     leak them. Registration tables are never read here.
//
// INTERNAL: only files inside src/lib/data may import this module.

import publishedStandingsJson from "@/data/imported/published-standings.json";
import type {
    ageGroups,
    clubs,
    coachAssignments,
    competitions,
    governorates,
    groups,
    matches,
    newsArticles,
    newsCategories,
    participations,
    persons,
    rosterEntries,
    seasons,
    stages,
    teams,
    venues,
} from "@/db/schema";
import type { StandingZone, TieBreaker } from "@/types";
import {
    adaptImportedData,
    type Dataset,
    type ImportedRaw,
    type PublishedStandingsTable,
} from "./adapter";

/**
 * A public row: the table's select shape minus the audit columns
 * (createdAt/updatedAt/deletedAt/version) and any extra column the public
 * site never reads. fetchDbRows selects exactly these columns, so
 * audit timestamps — three values on every one of ~16k rows — are
 * never transferred from Neon. `deletedAt` filtering happens in SQL.
 */
type PublicRow<T, Extra extends keyof T = never> = Omit<
    T,
    "createdAt" | "updatedAt" | "deletedAt" | "version" | Extra
>;

/** Every table the public site reads, as narrow Drizzle select rows. */
export type DbRows = {
    governorates: PublicRow<typeof governorates.$inferSelect>[];
    // age_groups has no audit columns.
    ageGroups: (typeof ageGroups.$inferSelect)[];
    // clubs.sourcePath is import provenance; the adapter drops it and
    // nothing public renders it, so it is not selected.
    clubs: PublicRow<typeof clubs.$inferSelect, "sourcePath">[];
    teams: PublicRow<typeof teams.$inferSelect>[];
    venues: PublicRow<typeof venues.$inferSelect>[];
    competitions: PublicRow<typeof competitions.$inferSelect>[];
    seasons: PublicRow<typeof seasons.$inferSelect>[];
    stages: PublicRow<typeof stages.$inferSelect>[];
    groups: PublicRow<typeof groups.$inferSelect>[];
    participations: PublicRow<typeof participations.$inferSelect>[];
    matches: PublicRow<typeof matches.$inferSelect>[];
    persons: PublicRow<typeof persons.$inferSelect>[];
    // guardianApproved is dashboard bookkeeping, never read publicly.
    rosterEntries: PublicRow<typeof rosterEntries.$inferSelect, "guardianApproved">[];
    coachAssignments: PublicRow<typeof coachAssignments.$inferSelect>[];
    newsCategories: PublicRow<typeof newsCategories.$inferSelect>[];
    newsArticles: PublicRow<typeof newsArticles.$inferSelect>[];
};

/**
 * Formats an instant the way the imported snapshot writes it: wall
 * time at a fixed +02:00 offset, all year. The snapshot does not use
 * Egypt's DST offset (+03:00 in summer), and the adapter's rules key
 * off that exact shape — a date-only match is a midnight start, and
 * duplicate fixtures are detected by identical start strings — so
 * formatting in true Cairo time would move September/October
 * midnights to 01:00 and change which matches are shown. The instant
 * itself is preserved either way; the UI renders it in Cairo time.
 */
function toSnapshotISO(instant: Date): string {
    const shifted = new Date(instant.getTime() + 2 * 60 * 60 * 1000);
    return `${shifted.toISOString().slice(0, 19)}+02:00`;
}

const idsOf = <T extends { id: string }>(rows: readonly T[]): Set<string> =>
    new Set(rows.map((row) => row.id));

/** An optional reference survives only while its target does. */
const keepRef = (id: string | null, targets: ReadonlySet<string>): string | null =>
    id !== null && targets.has(id) ? id : null;

/**
 * Builds the public Dataset from database rows.
 *
 * Throws when a core collection is empty: that means the database was
 * never seeded (or was emptied), and the caller must fall back to the
 * local snapshot instead of publishing an empty site. News, venues,
 * players and coaches may legitimately be empty.
 */
export function datasetFromDbRows(rows: DbRows): Dataset {
    const governorateRows = rows.governorates;
    const clubRows = rows.clubs;
    const teamRows = rows.teams;
    const competitionRows = rows.competitions;
    const matchRows = rows.matches;

    const core: ReadonlyArray<readonly [string, number]> = [
        ["governorates", governorateRows.length],
        ["clubs", clubRows.length],
        ["teams", teamRows.length],
        ["competitions", competitionRows.length],
        ["matches", matchRows.length],
    ];
    const empty = core.filter(([, count]) => count === 0).map(([name]) => name);
    if (empty.length > 0) {
        throw new Error(`Database dataset is not usable: empty core table(s): ${empty.join(", ")}`);
    }

    const governorateIds = idsOf(governorateRows);
    const clubIds = idsOf(clubRows);
    const teamIds = idsOf(teamRows);
    const competitionIds = idsOf(competitionRows);

    const venueRows = rows.venues.filter((row) => governorateIds.has(row.governorateId));
    const venueIds = idsOf(venueRows);

    const seasonRows = rows.seasons.filter((row) => competitionIds.has(row.competitionId));
    const seasonIds = idsOf(seasonRows);

    const stageRows = rows.stages.filter((row) => seasonIds.has(row.seasonId));
    const stageIds = idsOf(stageRows);

    const groupRows = rows.groups.filter((row) => stageIds.has(row.stageId));
    const groupIds = idsOf(groupRows);

    const participationRows = rows.participations.filter(
        (row) => groupIds.has(row.groupId) && teamIds.has(row.teamId),
    );

    const usableMatchRows = matchRows.filter(
        (row) =>
            groupIds.has(row.groupId) && teamIds.has(row.homeTeamId) && teamIds.has(row.awayTeamId),
    );

    const newsCategoryRows = rows.newsCategories;
    const newsCategoryIds = idsOf(newsCategoryRows);
    // A soft-deleted/missing category must never make live news vanish
    // (2026-12-30: /news showed 0 while 191 articles existed). Such
    // articles keep showing under a plain fallback category.
    const newsRows = rows.newsArticles;
    const needsFallbackCategory = newsRows.some((row) => !newsCategoryIds.has(row.categoryId));
    const FALLBACK_CATEGORY_ID = "news-category-fallback";

    const ageGroupByCode = new Map(rows.ageGroups.map((row) => [row.code, row]));

    const raw: ImportedRaw = {
        governorates: governorateRows.map((row) => ({
            id: row.id,
            slug: row.slug,
            name: row.name,
        })),
        venues: venueRows.map((row) => ({
            id: row.id,
            slug: row.slug,
            name: row.name,
            // The seed stored an empty address as null; the domain type
            // (and the UI) expects a string.
            address: row.address ?? "",
            area: row.area,
            governorateId: row.governorateId,
            latitude: row.latitude,
            longitude: row.longitude,
            mapUrl: row.mapUrl,
            imageUrl: row.imageUrl,
            description: row.description,
            capacity: row.capacity ?? undefined,
            courtType: row.courtType ?? undefined,
            surface: row.surface ?? undefined,
            facilities: row.facilities ?? undefined,
            openingHours: row.openingHours ?? undefined,
        })),
        competitions: competitionRows.map((row) => ({
            id: row.id,
            slug: row.slug,
            name: row.name,
            nameEn: row.nameEn,
            gender: row.gender,
            scope: row.scope,
            ageGroup: row.ageGroupCode
                ? {
                      code: row.ageGroupCode,
                      label: ageGroupByCode.get(row.ageGroupCode)?.label ?? row.ageGroupCode,
                  }
                : null,
            governorateId: keepRef(row.governorateId, governorateIds),
            logoUrl: row.logoUrl,
            description: row.description,
        })),
        seasons: seasonRows.map((row) => ({
            id: row.id,
            competitionId: row.competitionId,
            label: row.label,
            startDate: row.startDate,
            endDate: row.endDate,
            isCurrent: row.isCurrent,
        })),
        stages: stageRows.map((row) => ({
            id: row.id,
            seasonId: row.seasonId,
            name: row.name,
            type: row.type,
            order: row.order,
            scoringRules: row.scoringRules,
            tieBreakers: row.tieBreakers as TieBreaker[],
            linkedStageId: keepRef(row.linkedStageId, stageIds),
        })),
        groups: groupRows.map((row) => ({
            id: row.id,
            stageId: row.stageId,
            name: row.name,
            order: row.order,
            zones: row.zones as StandingZone[],
            isProvisional: row.isProvisional,
            notes: row.notes,
        })),
        clubs: clubRows.map((row) => ({
            id: row.id,
            slug: row.slug,
            name: row.name,
            nameIsRecorded: row.nameIsRecorded,
            regionLabel: row.regionLabel,
            declaredTeamCount: row.declaredTeamCount,
            nameEn: row.nameEn,
            governorateId: keepRef(row.governorateId, governorateIds),
            city: row.city,
            description: row.description,
            logoUrl: row.logoUrl,
        })),
        teams: teamRows.map((row) => ({
            id: row.id,
            slug: row.slug,
            name: row.name,
            nameEn: row.nameEn,
            shortName: row.shortName,
            clubId: keepRef(row.clubId, clubIds),
            country: row.country,
            squadLabel: row.squadLabel,
            logoUrl: row.logoUrl,
        })),
        participations: participationRows.map((row) => ({
            id: row.id,
            groupId: row.groupId,
            teamId: row.teamId,
        })),
        matches: usableMatchRows.map((row) => ({
            id: row.id,
            groupId: row.groupId,
            round: row.round,
            homeTeamId: row.homeTeamId,
            awayTeamId: row.awayTeamId,
            venueId: keepRef(row.venueId, venueIds),
            venueName: row.venueName,
            // Snapshot shape (fixed +02:00), not UTC: the adapter
            // derives startsAtIsDateOnly from a midnight start,
            // exactly as it does for the local snapshot.
            startsAt: toSnapshotISO(row.startsAt),
            status: row.status,
            statusNote: row.statusNote,
            homeScore: row.homeScore,
            awayScore: row.awayScore,
            quarterScores: row.quarterScores,
            period: row.period,
            postponedTo: row.postponedTo ? toSnapshotISO(row.postponedTo) : null,
            forfeitedByTeamId: keepRef(row.forfeitedByTeamId, teamIds),
            sourceName: row.sourceName,
            sourceUrl: row.sourceUrl,
            // The audit updatedAt is no longer selected (transfer).
            // Match.updatedAt is required by the domain type but is
            // not rendered or sorted on anywhere public, so startsAt
            // stands in as a deterministic placeholder. If a public
            // "last updated" display is ever added, select the real
            // column again instead of trusting this value.
            updatedAt: toSnapshotISO(row.startsAt),
        })),
        newsCategories: [
            ...newsCategoryRows.map((row) => ({
                id: row.id,
                slug: row.slug,
                name: row.name,
            })),
            ...(needsFallbackCategory
                ? [{ id: FALLBACK_CATEGORY_ID, slug: "general", name: "أخبار عامة" }]
                : []),
        ],
        news: newsRows.map((row) => ({
            id: row.id,
            slug: row.slug,
            title: row.title,
            excerpt: row.excerpt,
            body: row.body,
            categoryId: newsCategoryIds.has(row.categoryId) ? row.categoryId : FALLBACK_CATEGORY_ID,
            competitionId: keepRef(row.competitionId, competitionIds),
            clubId: keepRef(row.clubId, clubIds),
            teamId: keepRef(row.teamId, teamIds),
            imageUrl: row.imageUrl,
            publishedAt: toSnapshotISO(row.publishedAt),
            sourceName: row.sourceName,
            sourceUrl: row.sourceUrl,
        })),
        // The published standings tables are a verification-only
        // reference (never rendered, see adapter.ts) and have no table
        // in the schema, so the local snapshot stays their source;
        // without them, groups would lose their provisional flag.
        publishedStandings: publishedStandingsJson as PublishedStandingsTable[],
    };

    const dataset = adaptImportedData(raw);

    // The adapter re-derives a club's region/team count from the
    // flattened source-card name because the seed left those columns
    // null. Once the dashboard writes them, the columns win.
    const clubRowById = new Map(clubRows.map((row) => [row.id, row]));
    dataset.clubs = dataset.clubs.map((club) => {
        const row = clubRowById.get(club.id);
        if (!row || (row.regionLabel === null && row.declaredTeamCount === null)) {
            return club;
        }
        return {
            ...club,
            regionLabel: row.regionLabel ?? club.regionLabel,
            declaredTeamCount: row.declaredTeamCount ?? club.declaredTeamCount,
        };
    });

    // A date-only flag written by the dashboard wins over the
    // Cairo-midnight derivation (the seeded rows all carry false, so
    // the derivation stays in charge for them).
    const dateOnlyMatchIds = new Set(
        usableMatchRows.filter((row) => row.startsAtIsDateOnly).map((row) => row.id),
    );
    if (dateOnlyMatchIds.size > 0) {
        dataset.matches = dataset.matches.map((match) =>
            dateOnlyMatchIds.has(match.id) && !match.startsAtIsDateOnly
                ? { ...match, startsAtIsDateOnly: true }
                : match,
        );
    }

    // The adapter replaces news images with the local image package
    // because the seeded imageUrl hot-links the client's old site. A
    // site-local path, a dashboard data URL, or our own cloud-storage
    // URL written later is honoured; other external URLs never are.
    const newsRowById = new Map(newsRows.map((row) => [row.id, row]));
    dataset.news = dataset.news.map((article) => {
        const imageUrl = newsRowById.get(article.id)?.imageUrl;
        const honoured =
            imageUrl?.startsWith("/") ||
            imageUrl?.startsWith("data:image/") ||
            /^https:\/\/[^/]+\.public\.blob\.vercel-storage\.com\//.test(imageUrl ?? "");
        return honoured && imageUrl ? { ...article, imageUrl } : article;
    });

    // Players and coaches exist only in the database (the imported
    // snapshot has none). Privacy gate, see the header comment.
    const personRows = rows.persons;
    const personIds = idsOf(personRows);
    const roster = rows.rosterEntries.filter(
        (row) =>
            row.isPublic &&
            personIds.has(row.personId) &&
            teamIds.has(row.teamId) &&
            seasonIds.has(row.seasonId),
    );
    const coachRows = rows.coachAssignments.filter(
        (row) =>
            personIds.has(row.personId) && teamIds.has(row.teamId) && seasonIds.has(row.seasonId),
    );
    const publicPersonIds = new Set([
        ...roster.map((row) => row.personId),
        ...coachRows.map((row) => row.personId),
    ]);

    dataset.people = personRows
        .filter((row) => publicPersonIds.has(row.id))
        .map((row) => ({ id: row.id, fullName: row.displayName }));
    dataset.roster = roster.map((row) => ({
        id: row.id,
        seasonId: row.seasonId,
        teamId: row.teamId,
        personId: row.personId,
        jerseyNumber: row.jerseyNumber,
        position: row.position,
        isPublic: true,
    }));
    dataset.coachAssignments = coachRows.map((row) => ({
        id: row.id,
        seasonId: row.seasonId,
        teamId: row.teamId,
        personId: row.personId,
        role: row.role,
    }));

    return dataset;
}

// ---------------------------------------------------------------------------
// News slice split (cache separation, see cache-tags.ts)
//
// The dataset is built WHOLE above — adapter fixes, the news image
// rule and the fallback category all run exactly as before — and only
// then split for caching: the core entry carries no articles or
// categories, the news entry carries only those. Splitting after the
// build (instead of building two half-datasets from rows) is what
// keeps the two slices consistent with each other and with the local
// snapshot: optional article references were already nulled against
// the full core, and the fallback category already exists in the
// slice whenever an article needs it.
// ---------------------------------------------------------------------------

/** The news-only part of a Dataset: articles, categories, mock fixtures. */
export type NewsSlice = Pick<Dataset, "newsCategories" | "news" | "newsFixtures">;

/**
 * Splits a built dataset into the core (no news at all) and the news
 * slice. Pure; neither input arrays nor the dataset are mutated —
 * the core is a shallow copy with the news fields emptied, so a core
 * reader can never observe an article or a category.
 */
export function splitDatasetNews(dataset: Dataset): { core: Dataset; news: NewsSlice } {
    return {
        core: { ...dataset, newsCategories: [], news: [], newsFixtures: [] },
        news: {
            newsCategories: dataset.newsCategories,
            news: dataset.news,
            newsFixtures: dataset.newsFixtures,
        },
    };
}

/** Reassembles a full dataset from a core and a news slice (news readers). */
export function withNewsSlice(core: Dataset, news: NewsSlice): Dataset {
    return {
        ...core,
        newsCategories: news.newsCategories,
        news: news.news,
        newsFixtures: news.newsFixtures,
    };
}
