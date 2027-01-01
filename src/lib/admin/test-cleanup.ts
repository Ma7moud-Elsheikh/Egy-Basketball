// Pure candidate selection for the dashboard test-leftover cleanup tool.
//
// Safety contract (phase 5 hardening, 2027-01-01): an entity is a
// candidate ONLY when it carries a strong, explicit test marker —
// never a bare word that real content could contain. Linked rows
// (participations, matches) are candidates only when BOTH sides are
// test entities or the row itself carries a marker, so a real match
// against a test team is never swept up. Selection here deletes
// nothing; the UI additionally requires per-item opt-in plus a typed
// confirmation phrase, and every delete goes through the normal
// guarded, audited delete path.

import type { AdminCollection, AdminDataset } from "./types";

export const TEST_CLEANUP_CONFIRM_PHRASE = "حذف عناصر الاختبار";
export const TEST_CLEANUP_MAX_BATCH = 100;

const ORDER: { collection: AdminCollection; label: string }[] = [
    { collection: "matches", label: "مباراة" },
    { collection: "venues", label: "ملعب" },
    { collection: "participations", label: "مشاركة" },
    { collection: "news", label: "خبر" },
    { collection: "newsCategories", label: "تصنيف خبر" },
    { collection: "teams", label: "فريق" },
    { collection: "clubs", label: "نادي" },
    { collection: "groups", label: "مجموعة" },
    { collection: "stages", label: "مرحلة" },
    { collection: "seasons", label: "موسم" },
    { collection: "competitions", label: "بطولة" },
];

export type TestCleanupCandidate = {
    collection: AdminCollection;
    collectionLabel: string;
    id: string;
    name: string;
    slug: string | null;
    /** Why this entity matched, shown in the preview. */
    reason: string;
};

export type TestCleanupScan = {
    candidates: TestCleanupCandidate[];
    /** Linked rows touching a test entity but kept out for safety. */
    excludedLinked: number;
};

const MARKER_FIELDS = ["name", "title", "label", "note", "slug", "venueName"] as const;

/**
 * Returns the strong marker found in a value, or null. Strong means:
 * the unique QA code, an Arabic test name carrying a known run marker
 * (4827 / 7319 / the QA date), a test slug from those runs, or the
 * exact legacy A/B test names as whole tokens. A lone «اختبار» or a
 * lone number never matches.
 */
export function strongTestMarker(value: string): string | null {
    if (/QA0101X7/i.test(value)) return "علامة QA0101X7";
    if (/qa-test-[a-z]+-0101x7/i.test(value)) return "رابط اختبار QA0101X7";
    if (/اختبار/.test(value) && /(4827|7319)/.test(value)) {
        return value.includes("4827") ? "اختبار 4827" : "اختبار 7319";
    }
    if (/^(test|qa-test)-(4827|7319)(-|$)/i.test(value.trim())) {
        return value.includes("4827") ? "رابط اختبار 4827" : "رابط اختبار 7319";
    }
    if (/اختبار\s+(حذف|داشبورد|داش)/.test(value)) return "اختبار حذف/داشبورد";
    if (/(^|[\s\-_/])(muse[-\s]test|test-test|test2)([\s\-_/]|$)/i.test(value)) {
        return "اسم اختبار قديم (A/B)";
    }
    return null;
}

function entityMarker(entity: Record<string, unknown>): string | null {
    for (const key of MARKER_FIELDS) {
        const value = entity[key];
        if (typeof value !== "string") continue;
        const marker = strongTestMarker(value);
        if (marker) return marker;
    }
    return null;
}

function entityName(entity: Record<string, unknown>): string {
    for (const key of ["name", "title", "label", "note", "slug", "id"]) {
        const value = entity[key];
        if (typeof value === "string" && value.trim()) return value;
    }
    return String(entity.id ?? "");
}

export function scanTestCleanupCandidates(dataset: AdminDataset): TestCleanupScan {
    const testTeamIds = new Set(
        dataset.teams
            .filter((team) => entityMarker(team as unknown as Record<string, unknown>))
            .map((team) => team.id),
    );
    const testGroupIds = new Set(
        dataset.groups
            .filter((group) => entityMarker(group as unknown as Record<string, unknown>))
            .map((group) => group.id),
    );

    const candidates: TestCleanupCandidate[] = [];
    let excludedLinked = 0;

    for (const { collection, label } of ORDER) {
        const items = dataset[collection] as unknown as Record<string, unknown>[];
        for (const item of items) {
            const marker = entityMarker(item);
            let reason = marker;
            if (!reason && collection === "participations") {
                const teamIsTest = testTeamIds.has(String(item.teamId));
                const groupIsTest = testGroupIds.has(String(item.groupId));
                if (teamIsTest && groupIsTest) reason = "مشاركة فريق اختبار في مجموعة اختبار";
                else if (teamIsTest || groupIsTest) excludedLinked += 1;
            }
            if (!reason && collection === "matches") {
                const homeIsTest = testTeamIds.has(String(item.homeTeamId));
                const awayIsTest = testTeamIds.has(String(item.awayTeamId));
                if (homeIsTest && awayIsTest) reason = "مباراة بين فريقي اختبار";
                else if (homeIsTest || awayIsTest) excludedLinked += 1;
            }
            if (!reason) continue;
            candidates.push({
                collection,
                collectionLabel: label,
                id: String(item.id),
                name: entityName(item),
                slug: typeof item.slug === "string" && item.slug ? item.slug : null,
                reason,
            });
        }
    }
    return { candidates, excludedLinked };
}
