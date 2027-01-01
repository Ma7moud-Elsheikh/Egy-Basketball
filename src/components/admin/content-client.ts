"use client";

import type { StatsPage } from "@/lib/stats-pages";

// Client for /api/admin/content (stats pages, banner overrides, weekly
// attendance). Database mode is the norm; when the server says the
// database/tables are unavailable the screens keep their localStorage
// behaviour and must say so honestly.
//
// Optimistic lock (Stage 3): the revisions this tab read are cached
// here and sent back on every save; the server refuses a stale
// revision with 409 instead of letting this tab wipe a newer tab's
// edits. Saves of one kind are serialized so this tab's own debounced
// saves cannot race each other into a false 409.

export type AttendanceEntry = {
    id: string;
    place: string;
    day: string;
    date: string;
    coming: number;
    notComing: number;
};

export type ContentKind = "stats" | "banners" | "attendance";

export type AdminContent = {
    configured: boolean;
    statsPages: StatsPage[] | null;
    banners: Record<string, string> | null;
    attendance: AttendanceEntry[] | null;
    revisions: Record<ContentKind, number> | null;
};

const knownRevisions: Partial<Record<ContentKind, number>> = {};
const saveChains: Partial<Record<ContentKind, Promise<unknown>>> = {};

export async function fetchAdminContent(kind?: ContentKind): Promise<AdminContent | null> {
    try {
        // Ask for one kind only: the banners screen used to wait on
        // stats + attendance + revisions queries it never reads,
        // which is part of why dashboard screens sat on the loading
        // label for 10-16 seconds (2027-01-01 round 4).
        const response = await fetch(`/api/admin/content${kind ? `?kind=${kind}` : ""}`, {
            headers: { accept: "application/json" },
        });
        if (!response.ok) return null;
        const payload: unknown = await response.json().catch(() => null);
        if (typeof payload !== "object" || payload === null) return null;
        const content = payload as AdminContent;
        if (content.revisions) {
            for (const kind of ["stats", "banners", "attendance"] as const) {
                if (typeof content.revisions[kind] === "number") {
                    knownRevisions[kind] = content.revisions[kind];
                }
            }
        }
        return content;
    } catch {
        return null;
    }
}

async function saveOnce(
    kind: ContentKind,
    data: unknown,
): Promise<{ ok: boolean; error?: string }> {
    try {
        const response = await fetch("/api/admin/content", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                kind,
                data,
                expectedRevision: knownRevisions[kind] ?? null,
            }),
        });
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) {
            const error =
                typeof payload === "object" &&
                payload !== null &&
                typeof (payload as { error?: unknown }).error === "string"
                    ? (payload as { error: string }).error
                    : "تعذّر الحفظ في قاعدة البيانات.";
            return { ok: false, error };
        }
        const revision =
            typeof payload === "object" && payload !== null
                ? (payload as { revision?: unknown }).revision
                : null;
        if (typeof revision === "number") knownRevisions[kind] = revision;
        return { ok: true };
    } catch {
        return { ok: false, error: "تعذّر الاتصال بالخادم، فالتعديل لم يُحفظ." };
    }
}

export function saveAdminContent(
    kind: ContentKind,
    data: unknown,
): Promise<{ ok: boolean; error?: string }> {
    const previous = saveChains[kind] ?? Promise.resolve();
    const next = previous.then(
        () => saveOnce(kind, data),
        () => saveOnce(kind, data),
    );
    saveChains[kind] = next;
    return next;
}
