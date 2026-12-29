// Admin dashboard persistence on Neon Postgres (Stage 2).
//
// SERVER ONLY: imports the DB client and schema; never import from a
// client component. When DATABASE_URL is absent the API routes stay in
// local-overlay mode and never reach this module's queries.
//
// Design: the service functions (load / upsert / delete) depend on a
// narrow AdminDbPort, so the logic — validation, delete guard, audit
// entries, soft-delete resurrection, Postgres error mapping — is unit
// tested against an in-memory fake. createDrizzleAdminPort is the thin
// real adapter; writes go through db.batch() because the neon-http
// driver has no interactive transactions, and batch is atomic, so an
// entity write and its audit row land together or not at all.
//
// Deletes are SOFT (deleted_at): rows stay for audit/FK integrity
// (venues, rosters, stats reference dashboard entities), reads filter
// them out, and re-saving the same id resurrects the row.

import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, isNull } from "drizzle-orm";

import { getDb, hasDatabaseUrl, type Db } from "@/db";
import * as schema from "@/db/schema";
import type {
    Club,
    Competition,
    Governorate,
    Group,
    Match,
    NewsArticle,
    NewsCategory,
    Season,
    Stage,
    Team,
    TeamParticipation,
} from "@/types";
import { ADMIN_COLLECTIONS, parseAdminEntity, type AdminEntity } from "./entity-schemas";
import { deleteGuard } from "./repository";
import type { ActivityEntry, AdminCollection, AdminDataset } from "./types";

export { hasDatabaseUrl };

/** Error with an HTTP status and an Arabic message safe to show as-is. */
export class AdminDbError extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
        this.name = "AdminDbError";
    }
}

type Row = Record<string, unknown>;

export type AdminWriteOp =
    | { kind: "upsert"; collection: AdminCollection; row: Row }
    | { kind: "softDelete"; collection: AdminCollection; id: string; at: Date }
    | { kind: "upsertAgeGroup"; code: string; label: string }
    | {
          kind: "audit";
          entry: {
              id: string;
              action: "create" | "update" | "delete";
              collection: AdminCollection;
              entityId: string;
              label: string;
          };
      };

export interface AdminDbPort {
    /** Non-deleted rows of one collection, in display order. */
    listRows(collection: AdminCollection): Promise<Row[]>;
    /** One row by id, INCLUDING soft-deleted (resurrection checks). */
    findRow(collection: AdminCollection, id: string): Promise<Row | null>;
    /** Participation by its unique pair, including soft-deleted. */
    findParticipation(groupId: string, teamId: string): Promise<Row | null>;
    listAgeGroups(): Promise<{ code: string; label: string }[]>;
    /** Newest audit rows first. */
    listAudit(limit: number): Promise<Row[]>;
    /** Applies every op atomically (one Neon batch). */
    writeBatch(ops: AdminWriteOp[]): Promise<void>;
}

// ---------------------------------------------------------------------------
// Entity <-> row mapping (pure; round-trip tested for every collection)
// ---------------------------------------------------------------------------

function toIso(value: unknown): string {
    if (value instanceof Date) return value.toISOString();
    return typeof value === "string" ? value : new Date(0).toISOString();
}

function toIsoOrNull(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    return toIso(value);
}

function strOrNull(value: unknown): string | null {
    return typeof value === "string" && value !== "" ? value : null;
}

function numOrNull(value: unknown): number | null {
    return typeof value === "number" ? value : null;
}

/**
 * Domain entity -> table row. `now` stamps created/updated; the adapter
 * excludes created_at from the conflict-update set, so edits keep the
 * original creation time. deleted_at is cleared: saving resurrects.
 */
export function entityToRow(collection: AdminCollection, entity: AdminEntity, now: Date): Row {
    const audit = { createdAt: now, updatedAt: now, deletedAt: null };
    switch (collection) {
        case "governorates": {
            const e = entity as Governorate;
            return { id: e.id, slug: e.slug, name: e.name, ...audit };
        }
        case "competitions": {
            const e = entity as Competition;
            return {
                id: e.id,
                slug: e.slug,
                name: e.name,
                nameEn: e.nameEn,
                gender: e.gender,
                scope: e.scope,
                ageGroupCode: e.ageGroup?.code ?? null,
                governorateId: e.governorateId,
                logoUrl: e.logoUrl,
                description: e.description,
                ...audit,
            };
        }
        case "seasons": {
            const e = entity as Season;
            return {
                id: e.id,
                competitionId: e.competitionId,
                label: e.label,
                startDate: e.startDate,
                endDate: e.endDate,
                isCurrent: e.isCurrent,
                ...audit,
            };
        }
        case "stages": {
            const e = entity as Stage;
            return {
                id: e.id,
                seasonId: e.seasonId,
                name: e.name,
                type: e.type,
                order: e.order,
                scoringRules: e.scoringRules,
                tieBreakers: e.tieBreakers,
                linkedStageId: e.linkedStageId,
                ...audit,
            };
        }
        case "groups": {
            const e = entity as Group;
            return {
                id: e.id,
                stageId: e.stageId,
                name: e.name,
                order: e.order,
                zones: e.zones,
                isProvisional: e.isProvisional,
                notes: e.notes,
                ...audit,
            };
        }
        case "participations": {
            const e = entity as TeamParticipation;
            return { id: e.id, groupId: e.groupId, teamId: e.teamId, ...audit };
        }
        case "clubs": {
            const e = entity as Club;
            // sourcePath is deliberately absent: it is import provenance,
            // preserved on update and null for dashboard-created clubs.
            return {
                id: e.id,
                slug: e.slug,
                name: e.name,
                nameIsRecorded: e.nameIsRecorded,
                regionLabel: e.regionLabel,
                declaredTeamCount: e.declaredTeamCount,
                nameEn: e.nameEn,
                governorateId: e.governorateId,
                city: e.city,
                description: e.description,
                logoUrl: e.logoUrl,
                ...audit,
            };
        }
        case "teams": {
            const e = entity as Team;
            return {
                id: e.id,
                slug: e.slug,
                name: e.name,
                nameEn: e.nameEn,
                shortName: e.shortName,
                clubId: e.clubId,
                country: e.country,
                squadLabel: e.squadLabel,
                logoUrl: e.logoUrl,
                ...audit,
            };
        }
        case "matches": {
            const e = entity as Match;
            return {
                id: e.id,
                groupId: e.groupId,
                round: e.round,
                homeTeamId: e.homeTeamId,
                awayTeamId: e.awayTeamId,
                venueId: e.venueId,
                venueName: e.venueName,
                startsAt: new Date(e.startsAt),
                startsAtIsDateOnly: e.startsAtIsDateOnly,
                status: e.status,
                statusNote: e.statusNote,
                homeScore: e.homeScore,
                awayScore: e.awayScore,
                quarterScores: e.quarterScores,
                period: e.period,
                postponedTo: e.postponedTo ? new Date(e.postponedTo) : null,
                forfeitedByTeamId: e.forfeitedByTeamId,
                sourceName: e.sourceName,
                sourceUrl: e.sourceUrl,
                ...audit,
            };
        }
        case "newsCategories": {
            const e = entity as NewsCategory;
            return { id: e.id, slug: e.slug, name: e.name, ...audit };
        }
        case "news": {
            const e = entity as NewsArticle;
            return {
                id: e.id,
                slug: e.slug,
                title: e.title,
                excerpt: e.excerpt,
                body: e.body,
                categoryId: e.categoryId,
                competitionId: e.competitionId,
                clubId: e.clubId,
                teamId: e.teamId,
                imageUrl: e.imageUrl,
                publishedAt: new Date(e.publishedAt),
                sourceName: e.sourceName,
                sourceUrl: e.sourceUrl,
                ...audit,
            };
        }
    }
}

/** Table row -> domain entity (audit columns dropped, dates to ISO). */
export function rowToEntity(
    collection: AdminCollection,
    row: Row,
    ageGroupsByCode: ReadonlyMap<string, string> = new Map(),
): AdminEntity {
    switch (collection) {
        case "governorates":
            return {
                id: row.id as string,
                slug: row.slug as string,
                name: row.name as string,
            } satisfies Governorate;
        case "competitions": {
            const code = strOrNull(row.ageGroupCode);
            return {
                id: row.id as string,
                slug: row.slug as string,
                name: row.name as string,
                nameEn: strOrNull(row.nameEn),
                gender: row.gender as Competition["gender"],
                scope: row.scope as Competition["scope"],
                ageGroup: code ? { code, label: ageGroupsByCode.get(code) ?? code } : null,
                governorateId: strOrNull(row.governorateId),
                logoUrl: strOrNull(row.logoUrl),
                description: strOrNull(row.description),
            } satisfies Competition;
        }
        case "seasons":
            return {
                id: row.id as string,
                competitionId: row.competitionId as string,
                label: row.label as string,
                startDate: strOrNull(row.startDate)?.slice(0, 10) ?? null,
                endDate: strOrNull(row.endDate)?.slice(0, 10) ?? null,
                isCurrent: row.isCurrent === true,
            } satisfies Season;
        case "stages":
            return {
                id: row.id as string,
                seasonId: row.seasonId as string,
                name: row.name as string,
                type: row.type as Stage["type"],
                order: row.order as number,
                scoringRules: row.scoringRules as Stage["scoringRules"],
                tieBreakers: (row.tieBreakers ?? []) as Stage["tieBreakers"],
                linkedStageId: strOrNull(row.linkedStageId),
            } satisfies Stage;
        case "groups":
            return {
                id: row.id as string,
                stageId: row.stageId as string,
                name: row.name as string,
                order: row.order as number,
                zones: (row.zones ?? []) as Group["zones"],
                isProvisional: row.isProvisional === true,
                notes: (row.notes ?? []) as string[],
            } satisfies Group;
        case "participations":
            return {
                id: row.id as string,
                groupId: row.groupId as string,
                teamId: row.teamId as string,
            } satisfies TeamParticipation;
        case "clubs":
            return {
                id: row.id as string,
                slug: row.slug as string,
                name: row.name as string,
                nameIsRecorded: row.nameIsRecorded !== false,
                regionLabel: strOrNull(row.regionLabel),
                declaredTeamCount: numOrNull(row.declaredTeamCount),
                nameEn: strOrNull(row.nameEn),
                governorateId: strOrNull(row.governorateId),
                city: strOrNull(row.city),
                description: strOrNull(row.description),
                logoUrl: strOrNull(row.logoUrl),
            } satisfies Club;
        case "teams":
            return {
                id: row.id as string,
                slug: row.slug as string,
                name: row.name as string,
                nameEn: strOrNull(row.nameEn),
                shortName: strOrNull(row.shortName),
                clubId: strOrNull(row.clubId),
                country: strOrNull(row.country),
                squadLabel: strOrNull(row.squadLabel),
                logoUrl: strOrNull(row.logoUrl),
            } satisfies Team;
        case "matches":
            return {
                id: row.id as string,
                groupId: row.groupId as string,
                round: numOrNull(row.round),
                homeTeamId: row.homeTeamId as string,
                awayTeamId: row.awayTeamId as string,
                venueId: strOrNull(row.venueId),
                venueName: strOrNull(row.venueName),
                startsAt: toIso(row.startsAt),
                startsAtIsDateOnly: row.startsAtIsDateOnly === true,
                status: row.status as Match["status"],
                statusNote: strOrNull(row.statusNote),
                homeScore: numOrNull(row.homeScore),
                awayScore: numOrNull(row.awayScore),
                quarterScores: (row.quarterScores ?? null) as Match["quarterScores"],
                period: numOrNull(row.period),
                postponedTo: toIsoOrNull(row.postponedTo),
                forfeitedByTeamId: strOrNull(row.forfeitedByTeamId),
                sourceName: strOrNull(row.sourceName),
                sourceUrl: strOrNull(row.sourceUrl),
                updatedAt: toIso(row.updatedAt),
            } satisfies Match;
        case "newsCategories":
            return {
                id: row.id as string,
                slug: row.slug as string,
                name: row.name as string,
            } satisfies NewsCategory;
        case "news":
            return {
                id: row.id as string,
                slug: row.slug as string,
                title: row.title as string,
                excerpt: row.excerpt as string,
                body: strOrNull(row.body),
                categoryId: row.categoryId as string,
                competitionId: strOrNull(row.competitionId),
                clubId: strOrNull(row.clubId),
                teamId: strOrNull(row.teamId),
                imageUrl: strOrNull(row.imageUrl),
                publishedAt: toIso(row.publishedAt),
                sourceName: strOrNull(row.sourceName),
                sourceUrl: strOrNull(row.sourceUrl),
            } satisfies NewsArticle;
    }
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

function sanitizeLabel(label: unknown, fallback: string): string {
    return typeof label === "string" && label.trim() ? label.trim().slice(0, 300) : fallback;
}

/** Postgres error code, walking the cause chain (Neon wraps errors). */
function pgErrorCode(error: unknown): string | null {
    let current: unknown = error;
    for (let depth = 0; depth < 5 && current; depth += 1) {
        const code = (current as { code?: unknown }).code;
        if (typeof code === "string") return code;
        current = (current as { cause?: unknown }).cause;
    }
    return null;
}

function mapWriteError(error: unknown): AdminDbError {
    const code = pgErrorCode(error);
    if (code === "23505") {
        return new AdminDbError(
            409,
            "فيه عنصر تاني مستخدم نفس الرابط المختصر (slug) أو نفس الارتباط الفريد. غيّر الرابط المختصر وحاول مرة أخرى.",
        );
    }
    if (code === "23503") {
        return new AdminDbError(
            409,
            "العنصر مرتبط ببيانات غير موجودة في قاعدة البيانات (محافظة/نادٍ/فريق/مجموعة محذوفة أو غير مسجلة). حدّث الصفحة وراجع الارتباطات.",
        );
    }
    return new AdminDbError(
        502,
        "تعذّر الحفظ في قاعدة البيانات. التعديل لم يُحفظ — حاول مرة أخرى، ولو استمرت المشكلة راجع اتصال قاعدة البيانات.",
    );
}

async function loadDataset(port: AdminDbPort): Promise<AdminDataset> {
    const [ageGroups, ...collections] = await Promise.all([
        port.listAgeGroups(),
        ...ADMIN_COLLECTIONS.map((collection) => port.listRows(collection)),
    ]);
    const ageGroupsByCode = new Map(ageGroups.map((g) => [g.code, g.label]));
    const dataset = {} as AdminDataset;
    ADMIN_COLLECTIONS.forEach((collection, index) => {
        (dataset as Record<AdminCollection, AdminEntity[]>)[collection] = collections[index].map(
            (row) => rowToEntity(collection, row, ageGroupsByCode),
        );
    });
    return dataset;
}

const AUDIT_ACTIONS = new Set(["create", "update", "delete", "reset"]);

export async function loadAdminFromDb(
    port: AdminDbPort,
): Promise<{ dataset: AdminDataset; activity: ActivityEntry[] }> {
    const [dataset, auditRows] = await Promise.all([loadDataset(port), port.listAudit(50)]);
    const activity = auditRows
        .filter((row) => AUDIT_ACTIONS.has(row.action as string))
        .map((row): ActivityEntry => ({
            id: row.id as string,
            at: toIso(row.at),
            action: row.action as ActivityEntry["action"],
            collection: (row.collection as AdminCollection | null) ?? null,
            entityId: (row.entityId as string | null) ?? null,
            label: (row.label as string) ?? "",
        }));
    return { dataset, activity };
}

export async function upsertAdminEntity(
    port: AdminDbPort,
    collection: AdminCollection,
    rawEntity: unknown,
    rawLabel: unknown,
    now: Date = new Date(),
): Promise<{ action: "create" | "update"; entity: AdminEntity }> {
    const parsed = parseAdminEntity(collection, rawEntity);
    if (!parsed.ok) throw new AdminDbError(400, parsed.error);
    let entity = parsed.entity;

    let existing = await port.findRow(collection, entity.id);
    if (!existing && collection === "participations") {
        // The (group, team) pair is unique: re-adding a previously
        // removed participation resurrects its row instead of colliding
        // with the unique index under a fresh id.
        const participation = entity as TeamParticipation;
        const byPair = await port.findParticipation(participation.groupId, participation.teamId);
        if (byPair) {
            existing = byPair;
            entity = { ...participation, id: byPair.id as string };
        }
    }
    const action: "create" | "update" = existing && !existing.deletedAt ? "update" : "create";

    const row = entityToRow(collection, entity, now);
    const ops: AdminWriteOp[] = [];
    if (collection === "competitions") {
        const ageGroup = (entity as Competition).ageGroup;
        if (ageGroup) {
            ops.push({
                kind: "upsertAgeGroup",
                code: ageGroup.code,
                label: ageGroup.label,
            });
        }
    }
    ops.push({ kind: "upsert", collection, row });
    ops.push({
        kind: "audit",
        entry: {
            id: randomUUID(),
            action,
            collection,
            entityId: entity.id,
            label: sanitizeLabel(rawLabel, entity.id),
        },
    });

    try {
        await port.writeBatch(ops);
    } catch (error) {
        throw mapWriteError(error);
    }

    const ageGroupsByCode = new Map<string, string>();
    if (collection === "competitions") {
        const ageGroup = (entity as Competition).ageGroup;
        if (ageGroup) ageGroupsByCode.set(ageGroup.code, ageGroup.label);
    }
    return { action, entity: rowToEntity(collection, row, ageGroupsByCode) };
}

export async function deleteAdminEntity(
    port: AdminDbPort,
    collection: AdminCollection,
    id: string,
    rawLabel: unknown,
    now: Date = new Date(),
): Promise<void> {
    // Server-side referential guard over the CURRENT database state —
    // the same pure guard the UI uses, re-checked here so a stale tab
    // or a hand-made request cannot orphan records.
    const dataset = await loadDataset(port);
    if (!dataset[collection].some((entity) => entity.id === id)) {
        throw new AdminDbError(404, "العنصر غير موجود أصلًا في قاعدة البيانات.");
    }
    const verdict = deleteGuard(dataset, collection, id);
    if (!verdict.ok) {
        throw new AdminDbError(
            409,
            verdict.reason ?? "لا يمكن حذف العنصر لأنه مرتبط ببيانات أخرى.",
        );
    }
    try {
        await port.writeBatch([
            { kind: "softDelete", collection, id, at: now },
            {
                kind: "audit",
                entry: {
                    id: randomUUID(),
                    action: "delete",
                    collection,
                    entityId: id,
                    label: sanitizeLabel(rawLabel, id),
                },
            },
        ]);
    } catch (error) {
        throw mapWriteError(error);
    }
}

// ---------------------------------------------------------------------------
// Drizzle adapter (the only place table objects are touched)
// ---------------------------------------------------------------------------

const TABLES: Record<AdminCollection, unknown> = {
    governorates: schema.governorates,
    competitions: schema.competitions,
    seasons: schema.seasons,
    stages: schema.stages,
    groups: schema.groups,
    participations: schema.participations,
    clubs: schema.clubs,
    teams: schema.teams,
    matches: schema.matches,
    newsCategories: schema.newsCategories,
    news: schema.newsArticles,
};

export function createDrizzleAdminPort(db: Db): AdminDbPort {
    // The eleven tables share id/createdAt/updatedAt/deletedAt but differ
    // otherwise; the port boundary is Row-shaped on purpose, so the
    // adapter casts once here instead of threading eleven generics.
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const table = (collection: AdminCollection): any => TABLES[collection];

    return {
        async listRows(collection) {
            const t = table(collection);
            const ordering =
                collection === "stages" || collection === "groups"
                    ? [asc(t.order), asc(t.createdAt), asc(t.id)]
                    : collection === "matches"
                      ? [asc(t.startsAt), asc(t.id)]
                      : collection === "news"
                        ? [desc(t.publishedAt), asc(t.id)]
                        : [asc(t.createdAt), asc(t.id)];
            return db
                .select()
                .from(t)
                .where(isNull(t.deletedAt))
                .orderBy(...ordering);
        },
        async findRow(collection, id) {
            const t = table(collection);
            const rows = await db.select().from(t).where(eq(t.id, id)).limit(1);
            return rows[0] ?? null;
        },
        async findParticipation(groupId, teamId) {
            const rows = await db
                .select()
                .from(schema.participations)
                .where(
                    and(
                        eq(schema.participations.groupId, groupId),
                        eq(schema.participations.teamId, teamId),
                    ),
                )
                .limit(1);
            return rows[0] ?? null;
        },
        async listAgeGroups() {
            return db.select().from(schema.ageGroups);
        },
        async listAudit(limit) {
            return db.select().from(schema.auditLog).orderBy(desc(schema.auditLog.at)).limit(limit);
        },
        async writeBatch(ops) {
            const queries = ops.map((op): any => {
                switch (op.kind) {
                    case "upsert": {
                        const t = table(op.collection);
                        const set: Row = { ...op.row };
                        // Identity and original creation time never change.
                        delete set.id;
                        delete set.createdAt;
                        return db
                            .insert(t)
                            .values(op.row)
                            .onConflictDoUpdate({ target: t.id, set });
                    }
                    case "softDelete": {
                        const t = table(op.collection);
                        return db
                            .update(t)
                            .set({ deletedAt: op.at, updatedAt: op.at })
                            .where(eq(t.id, op.id));
                    }
                    case "upsertAgeGroup":
                        return db
                            .insert(schema.ageGroups)
                            .values({ code: op.code, label: op.label })
                            .onConflictDoUpdate({
                                target: schema.ageGroups.code,
                                set: { label: op.label },
                            });
                    case "audit":
                        return db.insert(schema.auditLog).values(op.entry);
                }
            });
            await db.batch(queries as [any, ...any[]]);
        },
    };
    /* eslint-enable @typescript-eslint/no-explicit-any */
}

/** Port for the configured database, or null in local-overlay mode. */
export function getAdminDbPort(): AdminDbPort | null {
    if (!hasDatabaseUrl()) return null;
    return createDrizzleAdminPort(getDb());
}
