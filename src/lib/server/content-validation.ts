// Full validation for dashboard content saves (Stage 3, 2026-12-31).
//
// Attendance used to be saved with NO validation at all and banners
// accepted any string that matched a loose regex (a 4 MB body of
// arbitrary URLs published to every visitor). These validators run on
// the server for every PUT /api/admin/content, whatever the client
// sent. Pure module, unit tested.

import type { AttendanceEntry } from "./content";

export const MAX_ATTENDANCE_ENTRIES = 200;
export const MAX_BANNER_ENTRIES = 100;
export const MAX_BANNER_URL_LENGTH = 2000;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedText(value: unknown, max: number): string | null {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed.length <= max ? trimmed : null;
}

function boundedCount(value: unknown): number | null {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100_000
        ? value
        : null;
}

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

export function validateAttendance(data: unknown): Validation<AttendanceEntry[]> {
    if (!Array.isArray(data)) return { ok: false, error: "بيانات حضور غير صالحة." };
    if (data.length > MAX_ATTENDANCE_ENTRIES) {
        return {
            ok: false,
            error: `سجلات الحضور أكثر من الحد المسموح (${MAX_ATTENDANCE_ENTRIES}).`,
        };
    }
    const seen = new Set<string>();
    const entries: AttendanceEntry[] = [];
    for (const raw of data) {
        if (!isRecord(raw)) return { ok: false, error: "سجل حضور غير صالح." };
        const id = boundedText(raw.id, 100);
        const place = boundedText(raw.place, 200);
        const day = boundedText(raw.day ?? "", 100);
        const date = boundedText(raw.date ?? "", 100);
        const coming = boundedCount(raw.coming ?? 0);
        const notComing = boundedCount(raw.notComing ?? 0);
        if (
            !id ||
            !place ||
            day === null ||
            date === null ||
            coming === null ||
            notComing === null
        ) {
            return {
                ok: false,
                error: "سجل حضور غير صالح: المكان مطلوب، والأعداد أعداد صحيحة غير سالبة، والنصوص بحدود معقولة.",
            };
        }
        if (seen.has(id)) return { ok: false, error: "فيه سجل حضور مكرر بنفس المعرّف." };
        seen.add(id);
        entries.push({ id, place, day, date, coming, notComing });
    }
    return { ok: true, value: entries };
}

/**
 * A banner image reference is safe only as an https URL (no embedded
 * credentials, no whitespace/control characters, bounded length) or a
 * site-local /images path without traversal. Data URLs are refused:
 * they would write the image itself into Postgres and publish it.
 */
export function isSafeBannerImageUrl(value: string): boolean {
    if (value.length === 0 || value.length > MAX_BANNER_URL_LENGTH) return false;
    if (/[\s\u0000-\u001f\u007f]/.test(value)) return false;
    if (value.startsWith("/images/")) {
        return /^\/images\/[\w./-]+$/.test(value) && !value.includes("..");
    }
    try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password;
    } catch {
        return false;
    }
}

export function validateBanners(data: unknown): Validation<Record<string, string>> {
    if (!isRecord(data)) return { ok: false, error: "بيانات بانرات غير صالحة." };
    const entries = Object.entries(data);
    if (entries.length > MAX_BANNER_ENTRIES) {
        return { ok: false, error: `البانرات أكثر من الحد المسموح (${MAX_BANNER_ENTRIES}).` };
    }
    const overrides: Record<string, string> = {};
    for (const [key, value] of entries) {
        if (key.length > 200 || !/^(zone|service):\S.*$/.test(key)) {
            return { ok: false, error: "مفتاح بانر غير صالح." };
        }
        if (typeof value !== "string") return { ok: false, error: "قيمة بانر غير صالحة." };
        if (value === "") continue; // empty = remove the override
        if (!isSafeBannerImageUrl(value)) {
            return {
                ok: false,
                error: "رابط صورة البانر غير صالح: الصور تُحفظ كرابط https آمن أو مسار /images فقط، ولا تُحفظ كبيانات داخل قاعدة البيانات.",
            };
        }
        overrides[key] = value;
    }
    return { ok: true, value: overrides };
}
