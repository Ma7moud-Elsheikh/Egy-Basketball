import { beforeEach, describe, expect, it } from "vitest";
import type { AdminCollection, AdminDataset } from "./types";
import {
    AdminDbError,
    deleteAdminEntity,
    entityToRow,
    invalidateAdminSeedCache,
    isTransientDbError,
    loadAdminFromDb,
    loadAdminFromDbCached,
    rowToEntity,
    upsertAdminEntity,
    type AdminDbPort,
    type AdminWriteOp,
    type DeleteReferenceCounts,
} from "./db-repository";
import { parseAdminEntity } from "./entity-schemas";
import { deleteGuard } from "./repository";

// Stage 2 (dashboard -> Neon) unit tests. No real database: the service
// runs against an in-memory AdminDbPort fake that records write batches,
// so validation, the server delete guard, audit entries, soft-delete
// resurrection and Postgres error mapping are all exercised. The thin
// Drizzle adapter itself needs a live Neon to verify (see report).

const NOW = new Date("2026-12-28T12:00:00.000Z");

const dataset: AdminDataset = {
    governorates: [{ id: "gov-1", slug: "cairo", name: "القاهرة" }],
    competitions: [
        {
            id: "comp-1",
            slug: "premier-men",
            name: "الدوري الممتاز رجال",
            nameEn: null,
            gender: "male",
            scope: "national",
            ageGroup: null,
            governorateId: null,
            logoUrl: null,
            description: null,
        },
        {
            id: "comp-2",
            slug: "u18-men",
            name: "تحت 18 سنة",
            nameEn: "U18",
            gender: "male",
            scope: "regional",
            ageGroup: { code: "u18", label: "تحت 18 سنة" },
            governorateId: "gov-1",
            logoUrl: "/images/x.png",
            description: "وصف",
        },
    ],
    seasons: [
        {
            id: "season-1",
            competitionId: "comp-1",
            label: "2026/2027",
            startDate: "2026-10-01",
            endDate: null,
            isCurrent: true,
        },
    ],
    stages: [
        {
            id: "stage-1",
            seasonId: "season-1",
            name: "الدور الأول",
            type: "league",
            order: 1,
            scoringRules: {
                winPoints: 2,
                lossPoints: 1,
                forfeitPoints: 0,
                awardedWinPoints: 2,
                awardedLossPoints: 0,
            },
            tieBreakers: ["league_points", "wins"],
            linkedStageId: null,
        },
    ],
    groups: [
        {
            id: "group-1",
            stageId: "stage-1",
            name: "المجموعة الأولى",
            order: 1,
            zones: [{ kind: "champion", fromRank: 1, toRank: 1, label: null }],
            isProvisional: false,
            notes: ["ملحوظة"],
        },
    ],
    participations: [{ id: "part-1", groupId: "group-1", teamId: "team-1" }],
    clubs: [
        {
            id: "club-1",
            slug: "zamalek",
            name: "الزمالك",
            nameIsRecorded: true,
            regionLabel: "الجيزة",
            declaredTeamCount: 9,
            nameEn: "Zamalek",
            governorateId: "gov-1",
            city: "الجيزة",
            description: null,
            logoUrl: null,
        },
    ],
    teams: [
        {
            id: "team-1",
            slug: "zamalek--squad-1",
            name: "الزمالك",
            nameEn: null,
            shortName: null,
            clubId: "club-1",
            country: null,
            squadLabel: "الفريق الأول",
            logoUrl: null,
        },
        {
            id: "team-2",
            slug: "ahly",
            name: "الأهلي",
            nameEn: null,
            shortName: null,
            clubId: null,
            country: null,
            squadLabel: null,
            logoUrl: null,
        },
    ],
    matches: [
        {
            id: "match-1",
            groupId: "group-1",
            round: 1,
            homeTeamId: "team-1",
            awayTeamId: "team-2",
            venueId: null,
            venueName: "صالة مغطاة",
            startsAt: "2026-12-01T18:00:00.000Z",
            startsAtIsDateOnly: false,
            status: "finished",
            statusNote: null,
            homeScore: 80,
            awayScore: 70,
            quarterScores: [{ home: 20, away: 18 }],
            period: null,
            postponedTo: null,
            forfeitedByTeamId: null,
            sourceName: null,
            sourceUrl: null,
            updatedAt: NOW.toISOString(),
        },
    ],
    newsCategories: [{ id: "cat-1", slug: "local", name: "محلي" }],
    news: [
        {
            id: "news-1",
            slug: "news-one",
            title: "خبر",
            excerpt: "ملخص",
            body: null,
            categoryId: "cat-1",
            competitionId: "comp-1",
            clubId: null,
            teamId: null,
            imageUrl: null,
            publishedAt: "2026-12-01T10:00:00.000Z",
            sourceName: null,
            sourceUrl: null,
        },
    ],
};

type Row = Record<string, unknown>;

/** In-memory port: rows per collection + recorded batches + audit rows. */
function fakePort(seed: AdminDataset = dataset) {
    const tables = new Map<string, Row[]>();
    for (const [collection, entities] of Object.entries(seed)) {
        tables.set(
            collection,
            entities.map((entity) => entityToRow(collection as keyof AdminDataset, entity, NOW)),
        );
    }
    const batches: AdminWriteOp[][] = [];
    const audit: Row[] = [];
    let writeError: unknown = null;
    // Transfer accounting + failure injection for the cache/retry tests:
    // listAgeGroups is called exactly once per full dataset load.
    const stats = { listRowsCalls: 0, loadAttempts: 0, countCalls: 0 };
    let loadFailures: unknown[] = [];
    let loadGate: Promise<void> | null = null;

    const live = (collection: string) =>
        (tables.get(collection) ?? []).filter((row) => !row.deletedAt);
    const countLive = (collection: string, predicate: (row: Row) => boolean) =>
        live(collection).filter(predicate).length;

    const port: AdminDbPort = {
        async listRows(collection) {
            stats.listRowsCalls += 1;
            return live(collection);
        },
        async countDeleteReferences(collection, id, participation) {
            stats.countCalls += 1;
            const counts: DeleteReferenceCounts = {
                competitions: 0,
                clubs: 0,
                seasons: 0,
                stages: 0,
                linkedStages: 0,
                groups: 0,
                participations: 0,
                teams: 0,
                matches: 0,
                news: 0,
            };
            switch (collection) {
                case "governorates":
                    counts.competitions = countLive("competitions", (r) => r.governorateId === id);
                    counts.clubs = countLive("clubs", (r) => r.governorateId === id);
                    break;
                case "competitions":
                    counts.seasons = countLive("seasons", (r) => r.competitionId === id);
                    counts.news = countLive("news", (r) => r.competitionId === id);
                    break;
                case "seasons":
                    counts.stages = countLive("stages", (r) => r.seasonId === id);
                    break;
                case "stages":
                    counts.groups = countLive("groups", (r) => r.stageId === id);
                    counts.linkedStages = countLive("stages", (r) => r.linkedStageId === id);
                    break;
                case "groups":
                    counts.matches = countLive("matches", (r) => r.groupId === id);
                    counts.participations = countLive("participations", (r) => r.groupId === id);
                    break;
                case "participations":
                    if (participation) {
                        counts.matches = countLive(
                            "matches",
                            (r) =>
                                r.groupId === participation.groupId &&
                                (r.homeTeamId === participation.teamId ||
                                    r.awayTeamId === participation.teamId),
                        );
                    }
                    break;
                case "clubs":
                    counts.teams = countLive("teams", (r) => r.clubId === id);
                    counts.news = countLive("news", (r) => r.clubId === id);
                    break;
                case "teams":
                    counts.matches = countLive(
                        "matches",
                        (r) => r.homeTeamId === id || r.awayTeamId === id,
                    );
                    counts.participations = countLive("participations", (r) => r.teamId === id);
                    counts.news = countLive("news", (r) => r.teamId === id);
                    break;
                case "newsCategories":
                    counts.news = countLive("news", (r) => r.categoryId === id);
                    break;
                case "matches":
                case "news":
                    break;
            }
            return counts;
        },
        async findRow(collection, id) {
            return (tables.get(collection) ?? []).find((row) => row.id === id) ?? null;
        },
        async findParticipation(groupId, teamId) {
            return (
                (tables.get("participations") ?? []).find(
                    (row) => row.groupId === groupId && row.teamId === teamId,
                ) ?? null
            );
        },
        async listAgeGroups() {
            stats.loadAttempts += 1;
            if (loadGate) await loadGate;
            const failure = loadFailures.shift();
            if (failure) throw failure;
            return [{ code: "u18", label: "تحت 18 سنة" }];
        },
        async listAudit(limit) {
            return audit.slice(0, limit);
        },
        async writeBatch(ops) {
            if (writeError) throw writeError;
            batches.push(ops);
            for (const op of ops) {
                if (op.kind === "upsert") {
                    const rows = tables.get(op.collection) ?? [];
                    const index = rows.findIndex((row) => row.id === op.row.id);
                    if (index >= 0) rows[index] = { ...rows[index], ...op.row };
                    else rows.push(op.row);
                    tables.set(op.collection, rows);
                } else if (op.kind === "softDelete") {
                    const row = (tables.get(op.collection) ?? []).find((item) => item.id === op.id);
                    if (row) row.deletedAt = op.at;
                } else if (op.kind === "audit") {
                    audit.unshift({ ...op.entry, at: NOW });
                }
            }
        },
    };
    return {
        port,
        tables,
        batches,
        audit,
        stats,
        failWritesWith(error: unknown) {
            writeError = error;
        },
        /** Next `errors.length` full loads throw, in order. */
        failLoadsWith(errors: unknown[]) {
            loadFailures = [...errors];
        },
        /** Hold full loads until the returned release is called. */
        gateLoads() {
            let release!: () => void;
            loadGate = new Promise<void>((resolve) => {
                release = resolve;
            });
            return () => {
                loadGate = null;
                release();
            };
        },
    };
}

describe("entity <-> row mapping", () => {
    it("round-trips every collection", () => {
        const ageGroups = new Map([["u18", "تحت 18 سنة"]]);
        for (const [collection, entities] of Object.entries(dataset)) {
            for (const entity of entities) {
                const row = entityToRow(collection as keyof AdminDataset, entity, NOW);
                expect(rowToEntity(collection as keyof AdminDataset, row, ageGroups)).toEqual(
                    entity,
                );
            }
        }
    });

    it("stamps audit columns and clears deletedAt (resurrection)", () => {
        const row = entityToRow("clubs", dataset.clubs[0], NOW);
        expect(row.createdAt).toBe(NOW);
        expect(row.updatedAt).toBe(NOW);
        expect(row.deletedAt).toBeNull();
        expect(row).not.toHaveProperty("sourcePath");
    });
});

describe("parseAdminEntity (server-side validation)", () => {
    it("accepts a valid entity and strips unknown fields", () => {
        const result = parseAdminEntity("clubs", {
            ...dataset.clubs[0],
            injected: "x",
        });
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.entity).not.toHaveProperty("injected");
    });

    it("rejects a match with the same home and away team", () => {
        const result = parseAdminEntity("matches", {
            ...dataset.matches[0],
            awayTeamId: "team-1",
        });
        expect(result.ok).toBe(false);
    });

    it("rejects bad slugs, enums and missing required fields", () => {
        expect(parseAdminEntity("clubs", { ...dataset.clubs[0], slug: "Bad Slug!" }).ok).toBe(
            false,
        );
        expect(
            parseAdminEntity("competitions", {
                ...dataset.competitions[0],
                gender: "mixed",
            }).ok,
        ).toBe(false);
        expect(parseAdminEntity("teams", { id: "t" }).ok).toBe(false);
    });

    it("keeps imported double-hyphen team slugs editable", () => {
        expect(parseAdminEntity("teams", dataset.teams[0]).ok).toBe(true);
    });
});

describe("loadAdminFromDb", () => {
    it("returns the dataset plus audit activity, hiding soft-deleted rows", async () => {
        const fake = fakePort();
        fake.tables.get("teams")![1].deletedAt = NOW;
        fake.audit.push({
            id: "a1",
            at: NOW,
            action: "update",
            collection: "clubs",
            entityId: "club-1",
            label: "الزمالك",
        });
        const { dataset: loaded, activity } = await loadAdminFromDb(fake.port);
        expect(loaded.teams.map((team) => team.id)).toEqual(["team-1"]);
        expect(loaded.competitions[1].ageGroup).toEqual({
            code: "u18",
            label: "تحت 18 سنة",
        });
        expect(activity).toHaveLength(1);
        expect(activity[0].action).toBe("update");
    });
});

describe("upsertAdminEntity", () => {
    it("creates with an audit entry in the same batch", async () => {
        const fake = fakePort();
        const club = { ...dataset.clubs[0], id: "club-2", slug: "ahly-club" };
        const result = await upsertAdminEntity(fake.port, "clubs", club, "الأهلي", NOW);
        expect(result.action).toBe("create");
        expect(fake.batches).toHaveLength(1);
        expect(fake.batches[0].map((op) => op.kind)).toEqual(["upsert", "audit"]);
        expect(fake.audit[0]).toMatchObject({
            action: "create",
            collection: "clubs",
            entityId: "club-2",
            label: "الأهلي",
        });
    });

    it("updates an existing row and logs update", async () => {
        const fake = fakePort();
        const result = await upsertAdminEntity(
            fake.port,
            "clubs",
            { ...dataset.clubs[0], city: "القاهرة" },
            "الزمالك",
            NOW,
        );
        expect(result.action).toBe("update");
        expect(fake.audit[0].action).toBe("update");
    });

    it("upserts the age group before a competition that carries one", async () => {
        const fake = fakePort();
        await upsertAdminEntity(
            fake.port,
            "competitions",
            {
                ...dataset.competitions[1],
                id: "comp-3",
                slug: "u16-men",
                ageGroup: { code: "u16", label: "تحت 16 سنة" },
            },
            "تحت 16",
            NOW,
        );
        expect(fake.batches[0].map((op) => op.kind)).toEqual(["upsertAgeGroup", "upsert", "audit"]);
    });

    it("resurrects a soft-deleted participation under its original id", async () => {
        const fake = fakePort();
        fake.tables.get("participations")![0].deletedAt = NOW;
        const result = await upsertAdminEntity(
            fake.port,
            "participations",
            { id: "part-new", groupId: "group-1", teamId: "team-1" },
            "الزمالك في المجموعة",
            NOW,
        );
        expect(result.action).toBe("create");
        expect(result.entity.id).toBe("part-1");
        expect(fake.tables.get("participations")![0].deletedAt).toBeNull();
    });

    it("rejects an invalid entity with 400 and writes nothing", async () => {
        const fake = fakePort();
        await expect(
            upsertAdminEntity(fake.port, "clubs", { id: "x" }, "x", NOW),
        ).rejects.toMatchObject({ status: 400 });
        expect(fake.batches).toHaveLength(0);
    });

    it("maps unique/FK Postgres errors to honest 409s", async () => {
        const fake = fakePort();
        fake.failWritesWith(Object.assign(new Error("dup"), { code: "23505" }));
        await expect(
            upsertAdminEntity(fake.port, "clubs", dataset.clubs[0], "x", NOW),
        ).rejects.toMatchObject({ status: 409 });

        const fakeFk = fakePort();
        fakeFk.failWritesWith(
            Object.assign(new Error("wrap"), {
                cause: Object.assign(new Error("fk"), { code: "23503" }),
            }),
        );
        await expect(
            upsertAdminEntity(fakeFk.port, "clubs", dataset.clubs[0], "x", NOW),
        ).rejects.toMatchObject({ status: 409 });
    });

    it("maps unknown write failures to 502 without leaking details", async () => {
        const fake = fakePort();
        fake.failWritesWith(new Error("postgres://secret-host/db"));
        const error = await upsertAdminEntity(fake.port, "clubs", dataset.clubs[0], "x", NOW).catch(
            (caught: unknown) => caught,
        );
        expect(error).toBeInstanceOf(AdminDbError);
        expect((error as AdminDbError).status).toBe(502);
        expect((error as AdminDbError).message).not.toContain("secret-host");
    });
});

describe("deleteAdminEntity", () => {
    it("soft-deletes with an audit entry when the guard allows", async () => {
        const fake = fakePort();
        await deleteAdminEntity(fake.port, "news", "news-1", "خبر", NOW);
        expect(fake.batches[0].map((op) => op.kind)).toEqual(["softDelete", "audit"]);
        expect(fake.tables.get("news")![0].deletedAt).toBe(NOW);
        const { dataset: loaded } = await loadAdminFromDb(fake.port);
        expect(loaded.news).toHaveLength(0);
    });

    it("server guard blocks deleting a club that still has teams", async () => {
        const fake = fakePort();
        await expect(
            deleteAdminEntity(fake.port, "clubs", "club-1", "الزمالك", NOW),
        ).rejects.toMatchObject({ status: 409 });
        expect(fake.batches).toHaveLength(0);
        expect(fake.tables.get("clubs")![0].deletedAt).toBeNull();
    });

    it("answers 404 for a missing entity", async () => {
        const fake = fakePort();
        await expect(deleteAdminEntity(fake.port, "clubs", "nope", "x", NOW)).rejects.toMatchObject(
            { status: 404 },
        );
    });

    it("answers 404 for an already soft-deleted entity", async () => {
        const fake = fakePort();
        fake.tables.get("clubs")![0].deletedAt = NOW;
        await expect(
            deleteAdminEntity(fake.port, "clubs", "club-1", "x", NOW),
        ).rejects.toMatchObject({ status: 404 });
    });

    it("never pulls the dataset: the guard runs on counts only", async () => {
        const fake = fakePort();
        await expect(
            deleteAdminEntity(fake.port, "teams", "team-1", "الزمالك", NOW),
        ).rejects.toMatchObject({ status: 409 });
        expect(fake.stats.listRowsCalls).toBe(0);
        expect(fake.stats.countCalls).toBe(1);

        const fakeNews = fakePort();
        await deleteAdminEntity(fakeNews.port, "news", "news-1", "خبر", NOW);
        expect(fakeNews.stats.listRowsCalls).toBe(0);
        expect(fakeNews.stats.countCalls).toBe(0);
    });

    it("soft-deleted references do not block deletion", async () => {
        const fake = fakePort();
        fake.tables.get("teams")![0].deletedAt = NOW; // club-1's only team
        await deleteAdminEntity(fake.port, "clubs", "club-1", "الزمالك", NOW);
        expect(fake.tables.get("clubs")![0].deletedAt).toBe(NOW);
    });

    // The count-based server guard must produce byte-identical Arabic
    // verdicts to the UI's dataset guard (repository.ts deleteGuard)
    // for every collection — same message, same count, same order.
    it("matches deleteGuard verdicts for every fixture entity", async () => {
        for (const [collection, entities] of Object.entries(dataset)) {
            for (const entity of entities) {
                const expected = deleteGuard(dataset, collection as AdminCollection, entity.id);
                const fake = fakePort();
                const outcome = await deleteAdminEntity(
                    fake.port,
                    collection as AdminCollection,
                    entity.id,
                    "x",
                    NOW,
                ).then(
                    () => ({ ok: true, reason: undefined as string | undefined }),
                    (error: unknown) => ({
                        ok: false,
                        reason: (error as AdminDbError).message,
                    }),
                );
                expect(outcome, `${collection}/${entity.id}`).toEqual({
                    ok: expected.ok,
                    reason: expected.reason,
                });
            }
        }
    });

    it("matches deleteGuard on the secondary reference of each guard", async () => {
        // Variants where the FIRST reference is absent and the second
        // one blocks (or a count > 1 must be reported exactly).
        const variants: AdminDataset[] = [
            // governorate blocked by clubs only
            {
                ...dataset,
                competitions: dataset.competitions.map((c) => ({ ...c, governorateId: null })),
            },
            // competition blocked by news only
            { ...dataset, seasons: [], stages: [], groups: [], participations: [], matches: [] },
            // stage blocked by linked stage only
            {
                ...dataset,
                groups: [],
                participations: [],
                matches: [],
                stages: [
                    dataset.stages[0],
                    { ...dataset.stages[0], id: "stage-2", linkedStageId: "stage-1" },
                ],
            },
            // group blocked by participations only
            { ...dataset, matches: [] },
            // club blocked by news only
            {
                ...dataset,
                teams: dataset.teams.map((t) => ({ ...t, clubId: null })),
                news: [{ ...dataset.news[0], clubId: "club-1", competitionId: null }],
            },
            // team blocked by participations only, then by news only
            { ...dataset, matches: [] },
            {
                ...dataset,
                matches: [],
                participations: [],
                news: [{ ...dataset.news[0], teamId: "team-1", competitionId: null }],
            },
            // participation with no matches: allowed
            { ...dataset, matches: [] },
            // counts above 1 are reported exactly
            {
                ...dataset,
                matches: [
                    dataset.matches[0],
                    { ...dataset.matches[0], id: "match-2" },
                    { ...dataset.matches[0], id: "match-3" },
                ],
            },
        ];
        const probes: [AdminCollection, string][] = [
            ["governorates", "gov-1"],
            ["competitions", "comp-1"],
            ["stages", "stage-1"],
            ["groups", "group-1"],
            ["clubs", "club-1"],
            ["teams", "team-1"],
            ["teams", "team-1"],
            ["participations", "part-1"],
            ["teams", "team-1"],
        ];
        for (const [index, variant] of variants.entries()) {
            const [collection, id] = probes[index];
            const expected = deleteGuard(variant, collection, id);
            const fake = fakePort(variant);
            const outcome = await deleteAdminEntity(fake.port, collection, id, "x", NOW).then(
                () => ({ ok: true, reason: undefined as string | undefined }),
                (error: unknown) => ({ ok: false, reason: (error as AdminDbError).message }),
            );
            expect(outcome, `variant ${index} ${collection}/${id}`).toEqual({
                ok: expected.ok,
                reason: expected.reason,
            });
        }
    });
});

describe("isTransientDbError", () => {
    const withCode = (code: string, message = "db error") =>
        Object.assign(new Error(message), { code });

    it("retries sleeping-compute and connection failures", () => {
        expect(isTransientDbError(new Error("fetch failed"))).toBe(true);
        expect(isTransientDbError(new Error("Connection timed out"))).toBe(true);
        expect(isTransientDbError(new Error("read ECONNRESET"))).toBe(true);
        expect(isTransientDbError(withCode("57P03"))).toBe(true);
        expect(isTransientDbError(withCode("08006"))).toBe(true);
        expect(isTransientDbError(withCode("53300"))).toBe(true);
    });

    it("never retries quota, auth, missing tables or unknown errors", () => {
        expect(
            isTransientDbError(
                new Error("Your account or project has exceeded the data transfer quota"),
            ),
        ).toBe(false);
        expect(isTransientDbError(withCode("28P01", "password authentication failed"))).toBe(false);
        expect(isTransientDbError(withCode("42P01", 'relation "clubs" does not exist'))).toBe(
            false,
        );
        expect(isTransientDbError(withCode("3D000"))).toBe(false);
        expect(isTransientDbError(new Error("something entirely new"))).toBe(false);
    });
});

describe("loadAdminFromDbCached (seed cache + dedupe + retry policy)", () => {
    const noSleep = async () => {};
    const T0 = 1_000_000;

    beforeEach(() => {
        invalidateAdminSeedCache();
    });

    it("serves repeat opens from cache within the TTL, force pulls for real", async () => {
        const fake = fakePort();
        await loadAdminFromDbCached(fake.port, { now: T0, sleep: noSleep });
        await loadAdminFromDbCached(fake.port, { now: T0 + 60_000, sleep: noSleep });
        expect(fake.stats.loadAttempts).toBe(1);

        await loadAdminFromDbCached(fake.port, { now: T0 + 60_000, force: true, sleep: noSleep });
        expect(fake.stats.loadAttempts).toBe(2);

        // After the TTL the next open pulls again.
        await loadAdminFromDbCached(fake.port, {
            now: T0 + 60_000 + 5 * 60 * 1000 + 1,
            sleep: noSleep,
        });
        expect(fake.stats.loadAttempts).toBe(3);
    });

    it("invalidation (a dashboard write) forces the next open to pull", async () => {
        const fake = fakePort();
        await loadAdminFromDbCached(fake.port, { now: T0, sleep: noSleep });
        invalidateAdminSeedCache();
        await loadAdminFromDbCached(fake.port, { now: T0 + 1000, sleep: noSleep });
        expect(fake.stats.loadAttempts).toBe(2);
    });

    it("dedupes concurrent opens into one pull", async () => {
        const fake = fakePort();
        const release = fake.gateLoads();
        const pending = Promise.all([
            loadAdminFromDbCached(fake.port, { now: T0, sleep: noSleep }),
            loadAdminFromDbCached(fake.port, { now: T0, sleep: noSleep }),
            loadAdminFromDbCached(fake.port, { now: T0, force: true, sleep: noSleep }),
        ]);
        release();
        const results = await pending;
        expect(fake.stats.loadAttempts).toBe(1);
        expect(results[0]).toBe(results[1]);
    });

    it("does not join or cache a pull that started before a write", async () => {
        const fake = fakePort();
        const release = fake.gateLoads();
        const stalePull = loadAdminFromDbCached(fake.port, { now: T0, sleep: noSleep });
        invalidateAdminSeedCache(); // a write lands mid-pull
        const freshPull = loadAdminFromDbCached(fake.port, { now: T0, sleep: noSleep });
        release();
        await Promise.all([stalePull, freshPull]);
        expect(fake.stats.loadAttempts).toBe(2);
        // The fresh pull populated the cache; the stale one did not
        // overwrite it, so the next open is served without a pull.
        await loadAdminFromDbCached(fake.port, { now: T0 + 1000, sleep: noSleep });
        expect(fake.stats.loadAttempts).toBe(2);
    });

    it("retries transient failures up to 3 attempts, then succeeds", async () => {
        const fake = fakePort();
        fake.failLoadsWith([new Error("fetch failed"), new Error("Connection timed out")]);
        const { dataset: loaded } = await loadAdminFromDbCached(fake.port, {
            now: T0,
            sleep: noSleep,
        });
        expect(loaded.clubs).toHaveLength(1);
        expect(fake.stats.loadAttempts).toBe(3);
    });

    it("fails fast on permanent errors: one pull, no blind retries", async () => {
        for (const failure of [
            new Error("Your account or project has exceeded the data transfer quota"),
            Object.assign(new Error("password authentication failed"), { code: "28P01" }),
            Object.assign(new Error('relation "clubs" does not exist'), { code: "42P01" }),
        ]) {
            invalidateAdminSeedCache();
            const fake = fakePort();
            fake.failLoadsWith([failure, failure, failure]);
            await expect(
                loadAdminFromDbCached(fake.port, { now: T0, sleep: noSleep }),
            ).rejects.toBe(failure);
            expect(fake.stats.loadAttempts).toBe(1);
        }
    });

    it("never caches a failure and never masks it with a stale copy", async () => {
        const fake = fakePort();
        await loadAdminFromDbCached(fake.port, { now: T0, sleep: noSleep });
        expect(fake.stats.loadAttempts).toBe(1);

        // Forced pull fails permanently: the error surfaces AND the old
        // snapshot is evicted, so the next open pulls (and fails or
        // succeeds) honestly instead of serving pre-failure data.
        fake.failLoadsWith([new Error("exceeded the data transfer quota")]);
        await expect(
            loadAdminFromDbCached(fake.port, { now: T0 + 1000, force: true, sleep: noSleep }),
        ).rejects.toThrow(/quota/);
        await loadAdminFromDbCached(fake.port, { now: T0 + 2000, sleep: noSleep });
        expect(fake.stats.loadAttempts).toBe(3);
    });
});
