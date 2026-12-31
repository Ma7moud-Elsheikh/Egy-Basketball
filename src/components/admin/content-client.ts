"use client";

import type { StatsPage } from "@/lib/stats-pages";

// Client for /api/admin/content (stats pages, banner overrides, weekly
// attendance). Database mode is the norm; when the server says the
// database/tables are unavailable the screens keep their localStorage
// behaviour and must say so honestly.

export type AttendanceEntry = {
    id: string;
    place: string;
    day: string;
    date: string;
    coming: number;
    notComing: number;
};

export type AdminContent = {
    configured: boolean;
    statsPages: StatsPage[] | null;
    banners: Record<string, string> | null;
    attendance: AttendanceEntry[] | null;
};

export async function fetchAdminContent(): Promise<AdminContent | null> {
    try {
        const response = await fetch("/api/admin/content", {
            headers: { accept: "application/json" },
        });
        if (!response.ok) return null;
        const payload: unknown = await response.json().catch(() => null);
        if (typeof payload !== "object" || payload === null) return null;
        return payload as AdminContent;
    } catch {
        return null;
    }
}

export async function saveAdminContent(
    kind: "stats" | "banners" | "attendance",
    data: unknown,
): Promise<{ ok: boolean; error?: string }> {
    try {
        const response = await fetch("/api/admin/content", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ kind, data }),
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
        return { ok: true };
    } catch {
        return { ok: false, error: "تعذّر الاتصال بالخادم، فالتعديل لم يُحفظ." };
    }
}
