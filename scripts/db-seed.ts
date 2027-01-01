// Seed: imported local data -> Neon Postgres (Stage 1, 2026-12-28).
//
//   Dry run (no DB, counts + FK check only):  npm run db:seed:dry
//   Real seed:  npm run db:seed -- --confirm-reseed
//
// RESEEDING OVERWRITES dashboard edits on seeded entities, so a real
// run requires the explicit --confirm-reseed flag, writes a pre-seed
// backup of the seeded tables first (backups/, gitignored), and
// applies every upsert in ONE atomic batch. Null source values never
// null out existing dashboard values (COALESCE), columns the seed
// does not map are preserved, and soft-deleted rows stay deleted.
// DATABASE_URL comes from the environment only and is never printed.
// No registration / minors' data is seeded — only the public dataset.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { sql } from "drizzle-orm";

import { getDb } from "../src/db/index";
import { backupToFile } from "./lib/db-backup-lib";
import {
    ageGroups,
    clubs,
    competitions,
    governorates,
    groups,
    matches,
    newsArticles,
    newsCategories,
    participations,
    seasons,
    stages,
    teams,
    venues,
} from "../src/db/schema";

const DATA_DIR = join(process.cwd(), "src/data/imported");
const dryRun = process.argv.includes("--dry-run");
const confirmed = process.argv.includes("--confirm-reseed");

function load<T>(file: string): T[] {
    return JSON.parse(readFileSync(join(DATA_DIR, file), "utf8")) as T[];
}

type Row = Record<string, unknown>;

const source = {
    governorates: load<Row>("governorates.json"),
    clubs: load<Row>("clubs.json"),
    teams: load<Row>("teams.json"),
    venues: load<Row>("venues.json"),
    competitions: load<Row>("competitions.json"),
    seasons: load<Row>("seasons.json"),
    stages: load<Row>("stages.json"),
    groups: load<Row>("groups.json"),
    participations: load<Row>("participations.json"),
    matches: load<Row>("matches.json"),
    newsCategories: load<Row>("news-categories.json"),
    news: load<Row>("news.json"),
};

// Age groups are embedded in competitions; collect the distinct codes.
const ageGroupRows = [
    ...new Map(
        source.competitions
            .map((c) => c.ageGroup as { code: string; label: string } | null)
            .filter((a): a is { code: string; label: string } => a !== null)
            .map((a) => [a.code, a]),
    ).values(),
];

const expected: Record<string, number> = {
    governorates: source.governorates.length,
    age_groups: ageGroupRows.length,
    clubs: source.clubs.length,
    teams: source.teams.length,
    venues: source.venues.length,
    competitions: source.competitions.length,
    seasons: source.seasons.length,
    stages: source.stages.length,
    groups: source.groups.length,
    participations: source.participations.length,
    matches: source.matches.length,
    news_categories: source.newsCategories.length,
    news_articles: source.news.length,
};

// FK integrity check against the source files themselves.
function checkRefs() {
    const ids = (rows: Row[]) => new Set(rows.map((r) => r.id as string));
    const sets = {
        governorates: ids(source.governorates),
        clubs: ids(source.clubs),
        teams: ids(source.teams),
        venues: ids(source.venues),
        competitions: ids(source.competitions),
        seasons: ids(source.seasons),
        stages: ids(source.stages),
        groups: ids(source.groups),
        newsCategories: ids(source.newsCategories),
    };
    const checks: [string, Row[], string, Set<string>][] = [
        ["clubs", source.clubs, "governorateId", sets.governorates],
        ["teams", source.teams, "clubId", sets.clubs],
        ["venues", source.venues, "governorateId", sets.governorates],
        ["competitions", source.competitions, "governorateId", sets.governorates],
        ["seasons", source.seasons, "competitionId", sets.competitions],
        ["stages", source.stages, "seasonId", sets.seasons],
        ["stages", source.stages, "linkedStageId", sets.stages],
        ["groups", source.groups, "stageId", sets.stages],
        ["participations", source.participations, "groupId", sets.groups],
        ["participations", source.participations, "teamId", sets.teams],
        ["matches", source.matches, "groupId", sets.groups],
        ["matches", source.matches, "homeTeamId", sets.teams],
        ["matches", source.matches, "awayTeamId", sets.teams],
        ["matches", source.matches, "venueId", sets.venues],
        ["matches", source.matches, "forfeitedByTeamId", sets.teams],
        ["news", source.news, "categoryId", sets.newsCategories],
        ["news", source.news, "competitionId", sets.competitions],
        ["news", source.news, "clubId", sets.clubs],
        ["news", source.news, "teamId", sets.teams],
    ];
    let orphans = 0;
    for (const [table, rows, field, set] of checks) {
        const bad = rows.filter((r) => r[field] != null && !set.has(r[field] as string)).length;
        if (bad > 0) console.log(`  FK FAIL ${table}.${field}: ${bad} orphans`);
        orphans += bad;
    }
    return orphans;
}

function printExpected() {
    console.log("Source counts (src/data/imported):");
    for (const [table, count] of Object.entries(expected)) {
        console.log(`  ${table}: ${count}`);
    }
}

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" ? v : null);
const dateOrNull = (v: unknown): string | null => str(v)?.slice(0, 10) ?? null;
const tsOrNull = (v: unknown): Date | null => {
    const s = str(v);
    return s ? new Date(s) : null;
};

// Statements are collected and applied in one atomic batch at the end:
// a failed reseed changes nothing instead of half-overwriting edits.
const pendingStatements: unknown[] = [];

function upsertAll(
    db: ReturnType<typeof getDb>,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    table: any,
    rows: Row[],
    label: string,
    tableName: string,
) {
    const BATCH = 200;
    for (let i = 0; i < rows.length; i += BATCH) {
        const batch = rows.slice(i, i + BATCH);
        if (batch.length === 0) continue;
        const set: Record<string, unknown> = {};
        for (const key of Object.keys(batch[0])) {
            if (key !== "id" && key !== "code") {
                // COALESCE: a null in the source never erases a value
                // the dashboard set; unmapped columns are untouched.
                set[key] = sql.raw(
                    `coalesce(excluded.${snake(key)}, "${tableName}".${snake(key)})`,
                );
            }
        }
        // Stamp updated_at on conflict-update: the public site's
        // delta refresh keys off it, so a reseed that rewrites rows
        // without moving updated_at would be invisible until the
        // next daily full pull. (age_groups has no audit columns.)
        if (table.updatedAt) set.updatedAt = sql`now()`;
        pendingStatements.push(
            db
                .insert(table)
                .values(batch)
                .onConflictDoUpdate({
                    target: table.id ?? table.code,
                    set,
                }),
        );
    }
    console.log(`  queued ${label}: ${rows.length}`);
}

function snake(camel: string): string {
    return camel.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

async function main() {
    printExpected();
    const orphans = checkRefs();
    console.log(
        orphans === 0 ? "FK check: PASS (0 orphans)" : `FK check: FAIL (${orphans} orphans)`,
    );
    if (orphans > 0) process.exit(1);

    if (dryRun) {
        console.log("Dry run: no database connection made. PASS");
        return;
    }
    if (!confirmed) {
        console.error(
            "Refusing to reseed without --confirm-reseed: reseeding overwrites dashboard edits on seeded entities. " +
                "Run `npm run db:seed -- --confirm-reseed` only when that is intended (a pre-seed backup is written first).",
        );
        process.exit(1);
    }

    const db = getDb();
    console.log("Writing pre-seed backup of the seeded tables...");
    await backupToFile("pre-seed", [
        "governorates",
        "age_groups",
        "clubs",
        "teams",
        "venues",
        "competitions",
        "seasons",
        "stages",
        "groups",
        "participations",
        "matches",
        "news_categories",
        "news_articles",
    ]);
    console.log("Seeding (FK-safe order, upsert on stable IDs, one atomic batch)...");

    upsertAll(db, governorates, source.governorates, "governorates", "governorates");
    upsertAll(db, ageGroups, ageGroupRows as Row[], "age_groups", "age_groups");
    upsertAll(
        db,
        clubs,
        source.clubs.map((c) => ({
            id: c.id,
            slug: c.slug,
            name: c.name,
            nameIsRecorded: String(c.name ?? "").trim() !== "",
            nameEn: str(c.nameEn),
            governorateId: str(c.governorateId),
            city: str(c.city),
            description: str(c.description),
            logoUrl: str(c.logoUrl),
            sourcePath: str(c.sourcePath),
        })),
        "clubs",
        "clubs",
    );
    upsertAll(
        db,
        teams,
        source.teams.map((t) => ({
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
        "teams",
        "teams",
    );
    upsertAll(
        db,
        venues,
        source.venues.map((v) => ({
            id: v.id,
            slug: v.slug,
            name: v.name,
            address: str(v.address),
            area: str(v.area),
            governorateId: v.governorateId,
            latitude: num(v.latitude),
            longitude: num(v.longitude),
            mapUrl: str(v.mapUrl),
            description: str(v.description),
        })),
        "venues",
        "venues",
    );
    upsertAll(
        db,
        competitions,
        source.competitions.map((c) => ({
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
        "competitions",
        "competitions",
    );
    upsertAll(
        db,
        seasons,
        source.seasons.map((s) => ({
            id: s.id,
            competitionId: s.competitionId,
            label: s.label,
            startDate: dateOrNull(s.startDate),
            endDate: dateOrNull(s.endDate),
            isCurrent: s.isCurrent === true,
        })),
        "seasons",
        "seasons",
    );
    // Stages first without the self-reference, then link them.
    upsertAll(
        db,
        stages,
        source.stages.map((s) => ({
            id: s.id,
            seasonId: s.seasonId,
            name: s.name,
            type: s.type,
            order: s.order,
            scoringRules: s.scoringRules,
            tieBreakers: s.tieBreakers,
            linkedStageId: null,
        })),
        "stages",
        "stages",
    );
    for (const s of source.stages) {
        if (s.linkedStageId) {
            pendingStatements.push(
                db
                    .update(stages)
                    .set({ linkedStageId: s.linkedStageId as string })
                    .where(sql`${stages.id} = ${s.id as string}`),
            );
        }
    }
    upsertAll(
        db,
        groups,
        source.groups.map((g) => ({
            id: g.id,
            stageId: g.stageId,
            name: g.name,
            order: g.order,
            zones: g.zones ?? [],
            isProvisional: g.isProvisional === true,
            notes: g.notes ?? [],
        })),
        "groups",
        "groups",
    );
    upsertAll(db, participations, source.participations, "participations", "participations");
    upsertAll(
        db,
        matches,
        source.matches.map((m) => ({
            id: m.id,
            groupId: m.groupId,
            round: num(m.round),
            homeTeamId: m.homeTeamId,
            awayTeamId: m.awayTeamId,
            venueId: str(m.venueId),
            venueName: str(m.venueName),
            startsAt: tsOrNull(m.startsAt) ?? new Date(0),
            startsAtIsDateOnly: m.startsAtIsDateOnly === true,
            status: m.status,
            statusNote: str(m.statusNote),
            homeScore: num(m.homeScore),
            awayScore: num(m.awayScore),
            quarterScores: m.quarterScores ?? null,
            period: num(m.period),
            postponedTo: tsOrNull(m.postponedTo),
            forfeitedByTeamId: str(m.forfeitedByTeamId),
            sourceName: str(m.sourceName),
            sourceUrl: str(m.sourceUrl),
        })),
        "matches",
        "matches",
    );
    upsertAll(db, newsCategories, source.newsCategories, "news_categories", "news_categories");
    upsertAll(
        db,
        newsArticles,
        source.news.map((n) => ({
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
            publishedAt: tsOrNull(n.publishedAt) ?? new Date(0),
            sourceName: str(n.sourceName),
            sourceUrl: str(n.sourceUrl),
        })),
        "news_articles",
        "news_articles",
    );

    await db.batch(pendingStatements as never);
    console.log(`Applied ${pendingStatements.length} statement(s) atomically.`);

    // Verification: row counts in DB vs source counts.
    console.log("Verification (database vs source):");
    let failed = 0;
    for (const [table, count] of Object.entries(expected)) {
        const rows = (await db.execute(
            sql.raw(`SELECT count(*)::int AS c FROM ${table}`),
        )) as unknown as { rows: { c: number }[] };
        const actual = rows.rows[0].c;
        const ok = actual >= count;
        if (!ok) failed++;
        console.log(`  ${ok ? "PASS" : "FAIL"} ${table}: db=${actual} source=${count}`);
    }
    if (failed > 0) {
        console.log(`Verification FAILED for ${failed} table(s).`);
        process.exit(1);
    }
    console.log("Verification PASS — seed complete.");
}

main().catch((err) => {
    // Name only: messages can embed row values.
    console.error("Seed failed:", err instanceof Error ? err.name : "UnknownError");
    process.exit(1);
});
