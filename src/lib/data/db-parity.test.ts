import { describe, expect, it, vi } from "vitest";

import clubsJson from "@/data/imported/clubs.json";
import competitionsJson from "@/data/imported/competitions.json";
import governoratesJson from "@/data/imported/governorates.json";
import groupsJson from "@/data/imported/groups.json";
import matchesJson from "@/data/imported/matches.json";
import newsCategoriesJson from "@/data/imported/news-categories.json";
import newsJson from "@/data/imported/news.json";
import participationsJson from "@/data/imported/participations.json";
import publishedStandingsJson from "@/data/imported/published-standings.json";
import seasonsJson from "@/data/imported/seasons.json";
import stagesJson from "@/data/imported/stages.json";
import teamsJson from "@/data/imported/teams.json";
import venuesJson from "@/data/imported/venues.json";
import { adaptImportedData, type ImportedRaw, type PublishedStandingsTable } from "./adapter";
import { datasetFromDbRows, type DbRows } from "./db-rows";

// Parity: rows built exactly the way scripts/db-seed.ts seeded them
// from the imported JSON must transform back into the same Dataset
// the local snapshot produces today — switching the public site to
// the database must not change what visitors see. (Match updatedAt
// is the one exception: the seed stamps it with the seed time.)

// The data layer reads the clock through "@/lib/time", which needs the
// Next.js runtime (same stub as data.test.ts).
vi.mock("@/lib/time", async () => {
    const actual = await import("@/lib/cairo-time");
    return { ...actual, getNow: async () => new Date("2026-11-02T10:00:00Z") };
});

type Row = Record<string, unknown>;
const rows = (data: unknown): Row[] => data as Row[];
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" ? v : null);
const audit = {
    createdAt: new Date("2026-12-28T00:00:00Z"),
    updatedAt: new Date("2026-12-28T00:00:00Z"),
    deletedAt: null,
};
const withAudit = <T extends object>(items: T[]) => items.map((item) => ({ ...item, ...audit }));

function seededRows(): DbRows {
    const competitions = rows(competitionsJson);
    const ageGroups = [
        ...new Map(
            competitions
                .map((c) => c.ageGroup as { code: string; label: string } | null)
                .filter((a): a is { code: string; label: string } => a !== null)
                .map((a) => [a.code, a]),
        ).values(),
    ];
    return {
        governorates: withAudit(rows(governoratesJson)) as DbRows["governorates"],
        ageGroups,
        clubs: withAudit(
            rows(clubsJson).map((c) => ({
                id: c.id,
                slug: c.slug,
                name: c.name,
                nameIsRecorded: String(c.name ?? "").trim() !== "",
                regionLabel: null,
                declaredTeamCount: null,
                nameEn: str(c.nameEn),
                governorateId: str(c.governorateId),
                city: str(c.city),
                description: str(c.description),
                logoUrl: str(c.logoUrl),
                sourcePath: str(c.sourcePath),
            })),
        ) as DbRows["clubs"],
        teams: withAudit(
            rows(teamsJson).map((t) => ({
                id: t.id,
                slug: t.slug,
                name: t.name,
                nameEn: str(t.nameEn),
                shortName: str(t.shortName),
                clubId: str(t.clubId),
                country: str(t.country),
                squadLabel: str(t.squadLabel),
                logoUrl: str(t.logoUrl),
            })),
        ) as DbRows["teams"],
        venues: withAudit(
            rows(venuesJson).map((v) => ({
                id: v.id,
                slug: v.slug,
                name: v.name,
                address: str(v.address),
                area: str(v.area),
                governorateId: v.governorateId,
                latitude: num(v.latitude),
                longitude: num(v.longitude),
                mapUrl: str(v.mapUrl),
                imageUrl: null,
                description: str(v.description),
                capacity: null,
                courtType: null,
                surface: null,
                facilities: null,
                openingHours: null,
            })),
        ) as DbRows["venues"],
        competitions: withAudit(
            competitions.map((c) => ({
                id: c.id,
                slug: c.slug,
                name: c.name,
                nameEn: str(c.nameEn),
                gender: c.gender,
                scope: c.scope,
                ageGroupCode: (c.ageGroup as { code: string } | null)?.code ?? null,
                governorateId: str(c.governorateId),
                logoUrl: str(c.logoUrl),
                description: str(c.description),
            })),
        ) as DbRows["competitions"],
        seasons: withAudit(
            rows(seasonsJson).map((s) => ({
                id: s.id,
                competitionId: s.competitionId,
                label: s.label,
                startDate: str(s.startDate)?.slice(0, 10) ?? null,
                endDate: str(s.endDate)?.slice(0, 10) ?? null,
                isCurrent: s.isCurrent === true,
            })),
        ) as DbRows["seasons"],
        stages: withAudit(
            rows(stagesJson).map((s) => ({
                id: s.id,
                seasonId: s.seasonId,
                name: s.name,
                type: s.type,
                order: s.order,
                scoringRules: s.scoringRules,
                tieBreakers: s.tieBreakers,
                linkedStageId: str(s.linkedStageId),
            })),
        ) as DbRows["stages"],
        groups: withAudit(
            rows(groupsJson).map((g) => ({
                id: g.id,
                stageId: g.stageId,
                name: g.name,
                order: g.order,
                zones: g.zones ?? [],
                isProvisional: g.isProvisional === true,
                notes: g.notes ?? [],
            })),
        ) as DbRows["groups"],
        participations: withAudit(rows(participationsJson)) as DbRows["participations"],
        matches: withAudit(
            rows(matchesJson).map((m) => ({
                id: m.id,
                groupId: m.groupId,
                round: num(m.round),
                homeTeamId: m.homeTeamId,
                awayTeamId: m.awayTeamId,
                venueId: str(m.venueId),
                venueName: str(m.venueName),
                startsAt: new Date(m.startsAt as string),
                startsAtIsDateOnly: false,
                status: m.status,
                statusNote: str(m.statusNote),
                homeScore: num(m.homeScore),
                awayScore: num(m.awayScore),
                quarterScores: m.quarterScores ?? null,
                period: num(m.period),
                postponedTo: str(m.postponedTo) ? new Date(m.postponedTo as string) : null,
                forfeitedByTeamId: str(m.forfeitedByTeamId),
                sourceName: str(m.sourceName),
                sourceUrl: str(m.sourceUrl),
            })),
        ) as DbRows["matches"],
        persons: [],
        rosterEntries: [],
        coachAssignments: [],
        newsCategories: withAudit(rows(newsCategoriesJson)) as DbRows["newsCategories"],
        newsArticles: withAudit(
            rows(newsJson).map((n) => ({
                id: n.id,
                slug: n.slug,
                title: n.title,
                excerpt: n.excerpt,
                body: str(n.body),
                categoryId: n.categoryId,
                competitionId: str(n.competitionId),
                clubId: str(n.clubId),
                teamId: str(n.teamId),
                imageUrl: str(n.imageUrl),
                publishedAt: new Date(n.publishedAt as string),
                sourceName: str(n.sourceName),
                sourceUrl: str(n.sourceUrl),
            })),
        ) as DbRows["newsArticles"],
    };
}

describe("database/local parity over the seeded snapshot", () => {
    const fromDb = datasetFromDbRows(seededRows());
    const fromLocal = adaptImportedData({
        governorates: governoratesJson,
        venues: venuesJson,
        competitions: competitionsJson,
        seasons: seasonsJson,
        stages: stagesJson,
        groups: groupsJson,
        clubs: clubsJson,
        teams: teamsJson,
        participations: participationsJson,
        matches: matchesJson,
        newsCategories: newsCategoriesJson,
        news: newsJson,
        publishedStandings: publishedStandingsJson as PublishedStandingsTable[],
    } as unknown as ImportedRaw);

    it("produces identical collections (except match updatedAt)", () => {
        // JSON round-trip: an explicit undefined (a column the seed
        // left null) and a missing key are the same value to the UI.
        // News publishedAt is normalized too: 31 snapshot articles
        // carry a bare date ("2026-12-15"); the database stores the
        // same instant as a full datetime ("2026-12-15T02:00:00+02:00").
        const stripUpdatedAt = (dataset: typeof fromDb) =>
            JSON.parse(
                JSON.stringify({
                    ...dataset,
                    matches: dataset.matches.map((match) => ({
                        ...match,
                        updatedAt: "",
                    })),
                    news: dataset.news.map((article) => ({
                        ...article,
                        publishedAt: article.publishedAt.slice(0, 10),
                    })),
                }),
            ) as unknown;
        const a = stripUpdatedAt(fromDb) as Record<string, unknown>;
        const b = stripUpdatedAt(fromLocal) as Record<string, unknown>;
        // Per-collection comparison so a failure names the collection
        // and the first differing record instead of dumping both sets.
        for (const key of Object.keys(b)) {
            const left = a[key];
            const right = b[key];
            if (JSON.stringify(left) === JSON.stringify(right)) continue;
            const leftItems = Array.isArray(left) ? left : [left];
            const rightItems = Array.isArray(right) ? right : [right];
            const index = leftItems.findIndex(
                (item, i) => JSON.stringify(item) !== JSON.stringify(rightItems[i]),
            );
            expect(
                { collection: key, length: leftItems.length, firstDiff: leftItems[index] },
                `collection ${key} differs from local`,
            ).toEqual({
                collection: key,
                length: rightItems.length,
                firstDiff: rightItems[index],
            });
        }
        expect(a).toEqual(b);
    });

    it("keeps the headline counts and date-only matches", () => {
        expect(fromDb.competitions).toHaveLength(158);
        expect(fromDb.teams).toHaveLength(2207);
        expect(fromDb.clubs).toHaveLength(574);
        expect(fromDb.matches).toHaveLength(fromLocal.matches.length);
        expect(fromDb.news).toHaveLength(191);
        expect(fromDb.matches.filter((m) => m.startsAtIsDateOnly)).toHaveLength(
            fromLocal.matches.filter((m) => m.startsAtIsDateOnly).length,
        );
        expect(fromDb.matches.filter((m) => m.startsAtIsDateOnly).length).toBeGreaterThan(2000);
    });
});
