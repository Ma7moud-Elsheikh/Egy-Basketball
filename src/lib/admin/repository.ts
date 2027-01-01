// Admin overlay repository: merge + local persistence + delete guards.
//
// ⚠️ DEMO STORAGE, NOT A BACKEND. Edits live in the browser's localStorage
// on top of the read-only seed (GET /api/admin/seed). They are per-browser,
// unauthenticated and never reach other visitors or the public site.
//
// POSTGRES/NEON: landed in Stage 2 (src/lib/admin/db-repository.ts +
// /api/admin/entities). mergeDataset/deleteGuard are reused server-side;
// this overlay remains ONLY for local mode (no DATABASE_URL), where the
// seed endpoint serves the imported snapshot and edits stay on-device.

import type { AdminCollection, AdminDataset, AdminOverlay, ActivityEntry } from "./types";

export const ADMIN_OVERLAY_STORAGE_KEY = "egy-basketball-admin-overlay-v1";

/** Activity log cap: enough history for a demo, bounded localStorage size. */
const MAX_ACTIVITY_ENTRIES = 200;

export function emptyOverlay(): AdminOverlay {
    return { upserts: {}, deletes: {}, activity: [] };
}

const COLLECTIONS: readonly AdminCollection[] = [
    "governorates",
    "competitions",
    "seasons",
    "stages",
    "groups",
    "participations",
    "clubs",
    "teams",
    "venues",
    "matches",
    "newsCategories",
    "news",
];

function hasId(value: unknown): value is { id: string } {
    return (
        typeof value === "object" &&
        value !== null &&
        typeof (value as { id?: unknown }).id === "string"
    );
}

/**
 * Applies an overlay to the seed: seed order is preserved, deleted ids are
 * dropped, upserts replace the seed entity with the same id in place, and
 * brand-new upserts append in overlay order. Pure; neither input is mutated.
 */
export function mergeDataset(seed: AdminDataset, overlay: AdminOverlay): AdminDataset {
    const merged = {} as AdminDataset;
    for (const collection of COLLECTIONS) {
        const deleted = new Set(overlay.deletes[collection] ?? []);
        const upserts = (overlay.upserts[collection] ?? []).filter(hasId);
        const upsertById = new Map(upserts.map((entity) => [entity.id, entity]));

        const items: unknown[] = [];
        const seen = new Set<string>();
        for (const entity of seed[collection]) {
            if (deleted.has(entity.id) && !upsertById.has(entity.id)) continue;
            items.push(upsertById.get(entity.id) ?? entity);
            seen.add(entity.id);
        }
        for (const entity of upserts) {
            if (!seen.has(entity.id)) items.push(entity);
        }
        // The overlay stores entities as unknown (one shape for every
        // collection); they were written by applyUpsert from typed values.
        (merged as Record<AdminCollection, unknown[]>)[collection] = items;
    }
    return merged;
}

// ---------------------------------------------------------------------------
// localStorage persistence (server-safe: no window → empty overlay / no-op)
// ---------------------------------------------------------------------------

function storage(): Storage | null {
    try {
        return typeof window === "undefined" ? null : window.localStorage;
    } catch {
        return null;
    }
}

function isOverlay(value: unknown): value is AdminOverlay {
    if (typeof value !== "object" || value === null) return false;
    const candidate = value as Partial<AdminOverlay>;
    return (
        typeof candidate.upserts === "object" &&
        candidate.upserts !== null &&
        typeof candidate.deletes === "object" &&
        candidate.deletes !== null &&
        Array.isArray(candidate.activity)
    );
}

/** Reads the stored overlay; empty on the server, when absent, or if corrupt. */
export function loadOverlay(): AdminOverlay {
    const store = storage();
    if (!store) return emptyOverlay();
    try {
        const raw = store.getItem(ADMIN_OVERLAY_STORAGE_KEY);
        if (!raw) return emptyOverlay();
        const parsed: unknown = JSON.parse(raw);
        return isOverlay(parsed) ? parsed : emptyOverlay();
    } catch {
        return emptyOverlay();
    }
}

export function saveOverlay(overlay: AdminOverlay): void {
    try {
        storage()?.setItem(ADMIN_OVERLAY_STORAGE_KEY, JSON.stringify(overlay));
    } catch {
        // Quota/privacy-mode failures must not crash the dashboard; the
        // in-memory overlay keeps working for the session.
    }
}

export function clearOverlay(): void {
    try {
        storage()?.removeItem(ADMIN_OVERLAY_STORAGE_KEY);
    } catch {
        // Same rationale as saveOverlay.
    }
}

// ---------------------------------------------------------------------------
// Pure overlay mutations (each returns a NEW overlay + an activity entry)
// ---------------------------------------------------------------------------

function activityEntry(
    action: ActivityEntry["action"],
    collection: AdminCollection | null,
    entityId: string | null,
    label: string,
): ActivityEntry {
    return {
        id:
            typeof crypto !== "undefined" && "randomUUID" in crypto
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        at: new Date().toISOString(),
        action,
        collection,
        entityId,
        label,
    };
}

function withActivity(overlay: AdminOverlay, entry: ActivityEntry): AdminOverlay {
    return { ...overlay, activity: [entry, ...overlay.activity].slice(0, MAX_ACTIVITY_ENTRIES) };
}

/**
 * Creates or updates one entity in the overlay and logs it. `options.isNew`
 * tells the log whether this is a create or an update of a seed entity;
 * without it, an id already present in the overlay counts as an update and
 * anything else as a create. Upserting also lifts any delete tombstone.
 */
export function applyUpsert<T extends { id: string }>(
    overlay: AdminOverlay,
    collection: AdminCollection,
    entity: T,
    label: string,
    options: { isNew?: boolean } = {},
): AdminOverlay {
    const existing = (overlay.upserts[collection] ?? []).filter(hasId);
    const alreadyInOverlay = existing.some((item) => item.id === entity.id);
    const upserts = alreadyInOverlay
        ? existing.map((item) => (item.id === entity.id ? entity : item))
        : [...existing, entity];
    const deletes = (overlay.deletes[collection] ?? []).filter((id) => id !== entity.id);
    const isNew = options.isNew ?? !alreadyInOverlay;

    return withActivity(
        {
            ...overlay,
            upserts: { ...overlay.upserts, [collection]: upserts },
            deletes: { ...overlay.deletes, [collection]: deletes },
        },
        activityEntry(isNew ? "create" : "update", collection, entity.id, label),
    );
}

/**
 * Deletes one entity: drops any pending upsert and records a tombstone so
 * the seed entity disappears after merging. Call deleteGuard first — this
 * function does not check references. Pure; logs the deletion.
 */
export function applyDelete(
    overlay: AdminOverlay,
    collection: AdminCollection,
    id: string,
    label: string,
): AdminOverlay {
    const upserts = (overlay.upserts[collection] ?? []).filter(
        (item) => !(hasId(item) && item.id === id),
    );
    const deletes = [...new Set([...(overlay.deletes[collection] ?? []), id])];

    return withActivity(
        {
            ...overlay,
            upserts: { ...overlay.upserts, [collection]: upserts },
            deletes: { ...overlay.deletes, [collection]: deletes },
        },
        activityEntry("delete", collection, id, label),
    );
}

/** Discards every local edit, keeping a single "reset" entry in the log. */
export function resetOverlay(): AdminOverlay {
    return {
        upserts: {},
        deletes: {},
        activity: [activityEntry("reset", null, null, "إعادة تعيين كل التعديلات المحلية")],
    };
}

// ---------------------------------------------------------------------------
// Delete guard: an entity still referenced elsewhere must not be deleted
// ---------------------------------------------------------------------------

export type DeleteGuardResult = { ok: boolean; reason?: string };

const blocked = (reason: string): DeleteGuardResult => ({ ok: false, reason });
const allowed: DeleteGuardResult = { ok: true };

/**
 * Checks the MERGED dataset for references to `id` inside `collection`.
 * Returns an Arabic reason (with the blocking count) when deletion would
 * orphan other records; the UI shows it instead of deleting.
 */
export function deleteGuard(
    dataset: AdminDataset,
    collection: AdminCollection,
    id: string,
): DeleteGuardResult {
    if (!dataset[collection].some((entity) => entity.id === id)) {
        return blocked("العنصر غير موجود أصلًا في البيانات الحالية.");
    }

    switch (collection) {
        case "governorates": {
            const competitions = dataset.competitions.filter((c) => c.governorateId === id).length;
            if (competitions > 0)
                return blocked(`لا يمكن حذف المحافظة: مرتبطة بـ ${competitions} بطولة.`);
            const clubs = dataset.clubs.filter((c) => c.governorateId === id).length;
            if (clubs > 0) return blocked(`لا يمكن حذف المحافظة: مرتبطة بـ ${clubs} نادٍ.`);
            const venues = dataset.venues.filter((v) => v.governorateId === id).length;
            if (venues > 0)
                return blocked(`لا يمكن حذف المحافظة: بها ${venues} ملعب.`);
            return allowed;
        }
        case "competitions": {
            const seasons = dataset.seasons.filter((s) => s.competitionId === id).length;
            if (seasons > 0)
                return blocked(`لا يمكن حذف البطولة: لها ${seasons} موسم. احذف المواسم أولًا.`);
            const news = dataset.news.filter((n) => n.competitionId === id).length;
            if (news > 0) return blocked(`لا يمكن حذف البطولة: مرتبطة بـ ${news} خبر.`);
            return allowed;
        }
        case "seasons": {
            const stages = dataset.stages.filter((s) => s.seasonId === id).length;
            if (stages > 0)
                return blocked(`لا يمكن حذف الموسم: له ${stages} مرحلة. احذف المراحل أولًا.`);
            return allowed;
        }
        case "stages": {
            const groups = dataset.groups.filter((g) => g.stageId === id).length;
            if (groups > 0)
                return blocked(`لا يمكن حذف المرحلة: لها ${groups} مجموعة. احذف المجموعات أولًا.`);
            const linked = dataset.stages.filter((s) => s.linkedStageId === id).length;
            if (linked > 0)
                return blocked(
                    "لا يمكن حذف المرحلة: مرتبطة كدوري مرتبط بمرحلة أخرى. فك الارتباط أولًا.",
                );
            return allowed;
        }
        case "groups": {
            const matches = dataset.matches.filter((m) => m.groupId === id).length;
            if (matches > 0)
                return blocked(
                    `لا يمكن حذف المجموعة: لها ${matches} مباراة. احذف المباريات أولًا.`,
                );
            const participations = dataset.participations.filter((p) => p.groupId === id).length;
            if (participations > 0)
                return blocked(
                    `لا يمكن حذف المجموعة: بها ${participations} فريق مشارك. أزل المشاركات أولًا.`,
                );
            return allowed;
        }
        case "participations": {
            const participation = dataset.participations.find((p) => p.id === id);
            const matches = dataset.matches.filter(
                (m) =>
                    m.groupId === participation?.groupId &&
                    (m.homeTeamId === participation?.teamId ||
                        m.awayTeamId === participation?.teamId),
            ).length;
            if (matches > 0)
                return blocked(
                    `لا يمكن إزالة مشاركة الفريق: له ${matches} مباراة في هذه المجموعة.`,
                );
            return allowed;
        }
        case "clubs": {
            const teams = dataset.teams.filter((t) => t.clubId === id).length;
            if (teams > 0)
                return blocked(`لا يمكن حذف النادي: له ${teams} فريق. احذف الفرق أولًا.`);
            const news = dataset.news.filter((n) => n.clubId === id).length;
            if (news > 0) return blocked(`لا يمكن حذف النادي: مرتبط بـ ${news} خبر.`);
            return allowed;
        }
        case "teams": {
            const matches = dataset.matches.filter(
                (m) => m.homeTeamId === id || m.awayTeamId === id,
            ).length;
            if (matches > 0)
                return blocked(`لا يمكن حذف الفريق: له ${matches} مباراة. احذفها أولًا.`);
            const participations = dataset.participations.filter((p) => p.teamId === id).length;
            if (participations > 0)
                return blocked(
                    `لا يمكن حذف الفريق: مشارك في ${participations} مجموعة. أزل المشاركات أولًا.`,
                );
            const news = dataset.news.filter((n) => n.teamId === id).length;
            if (news > 0) return blocked(`لا يمكن حذف الفريق: مرتبط بـ ${news} خبر.`);
            return allowed;
        }
        case "newsCategories": {
            const news = dataset.news.filter((n) => n.categoryId === id).length;
            if (news > 0)
                return blocked(
                    `لا يمكن حذف التصنيف: به ${news} خبر. انقل الأخبار لتصنيف آخر أولًا.`,
                );
            return allowed;
        }
        case "venues": {
            const matches = dataset.matches.filter((m) => m.venueId === id).length;
            if (matches > 0)
                return blocked(
                    `لا يمكن حذف الملعب: مرتبط بـ ${matches} مباراة. انقل المباريات لملعب آخر أو احذفها أولًا.`,
                );
            return allowed;
        }
        case "matches":
        case "news":
            return allowed;
    }
}
