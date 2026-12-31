"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import type { AdminCollection } from "@/lib/admin/types";
import { useAdmin } from "./admin-provider";

// Safe cleanup for test leftovers (2026-12-29/30 A/B entities, test2,
// «اختبار حذف…»). Lists ONLY entities whose name/slug/note matches a
// test pattern, deletes them in dependency order through the normal
// guarded delete (soft delete in DB mode), and reports per-item
// results. Nothing is deleted without pressing the button + confirm.

const TEST_PATTERN =
    /muse test|test-test|test2|اختبار حذف|اختبار داش/i;

const ORDER: { collection: AdminCollection; label: string }[] = [
    { collection: "matches", label: "مباراة" },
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

type Candidate = {
    collection: AdminCollection;
    collectionLabel: string;
    id: string;
    name: string;
};

function entityName(entity: Record<string, unknown>): string {
    for (const key of ["name", "title", "label", "note", "slug", "id"]) {
        const value = entity[key];
        if (typeof value === "string" && value.trim()) return value;
    }
    return String(entity.id ?? "");
}

function matchesTest(entity: Record<string, unknown>): boolean {
    return ["name", "title", "label", "note", "slug", "id", "venueName"].some(
        (key) => {
            const value = entity[key];
            return typeof value === "string" && TEST_PATTERN.test(value);
        },
    );
}

export function TestCleanup() {
    const { dataset, remove, toast } = useAdmin();
    const [busy, setBusy] = useState(false);
    const [results, setResults] = useState<string[]>([]);

    const candidates = useMemo<Candidate[]>(() => {
        if (!dataset) return [];
        const testTeamIds = new Set(
            dataset.teams.filter((team) => matchesTest(team as never)).map((t) => t.id),
        );
        const testGroupIds = new Set(
            dataset.groups.filter((group) => matchesTest(group as never)).map((g) => g.id),
        );
        const found: Candidate[] = [];
        for (const { collection, label } of ORDER) {
            const items = dataset[collection] as unknown as Record<string, unknown>[];
            for (const item of items) {
                const linkedToTest =
                    collection === "participations" &&
                    (testTeamIds.has(String(item.teamId)) ||
                        testGroupIds.has(String(item.groupId)));
                const matchOfTestTeams =
                    collection === "matches" &&
                    (testTeamIds.has(String(item.homeTeamId)) ||
                        testTeamIds.has(String(item.awayTeamId)));
                if (matchesTest(item) || linkedToTest || matchOfTestTeams) {
                    found.push({
                        collection,
                        collectionLabel: label,
                        id: String(item.id),
                        name: entityName(item),
                    });
                }
            }
        }
        return found;
    }, [dataset]);

    async function cleanup() {
        if (
            !window.confirm(
                `هيتم حذف ${candidates.length} عنصر تجريبي من قاعدة البيانات (حذف ناعم قابل للاسترجاع من القاعدة). متأكد؟`,
            )
        ) {
            return;
        }
        setBusy(true);
        const log: string[] = [];
        for (const candidate of candidates) {
            const result = await remove(
                candidate.collection,
                candidate.id,
                candidate.name,
            );
            log.push(
                result.ok
                    ? `اتحذف: ${candidate.collectionLabel} «${candidate.name}»`
                    : `ما اتحذفش: ${candidate.collectionLabel} «${candidate.name}» — ${result.reason ?? "سبب غير معروف"}`,
            );
            setResults([...log]);
        }
        setBusy(false);
        toast("خلص تنظيف بقايا الاختبار — راجع النتائج تحت.");
    }

    return (
        <section aria-label="تنظيف بقايا الاختبار">
            <h2 className="font-display text-2xl">تنظيف بقايا الاختبار</h2>
            <span aria-hidden="true" className="mt-2 block h-1 w-14 rounded-full bg-brand" />
            <Card variant="solid" className="mt-4 p-5">
                {candidates.length === 0 ? (
                    <p className="text-sm text-ink-soft">
                        مفيش عناصر تجريبية مطابقة لأنماط الاختبار في البيانات الحالية.
                    </p>
                ) : (
                    <>
                        <p className="text-sm leading-7 text-ink-soft">
                            العناصر دي أسماؤها مطابقة لأنماط الاختبار (muse test /
                            test-test / test2 / اختبار حذف). الحذف ناعم في قاعدة
                            البيانات وبيتم بترتيب التبعيات، وكل عنصر نتيجته بتظهر تحت.
                        </p>
                        <ul className="mt-3 flex flex-col gap-1 text-sm">
                            {candidates.map((candidate) => (
                                <li key={`${candidate.collection}-${candidate.id}`} className="break-words">
                                    {candidate.collectionLabel}: {candidate.name}
                                </li>
                            ))}
                        </ul>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void cleanup()}
                            className="mt-4 min-h-11 rounded-chip bg-red-500 px-5 font-bold text-white disabled:opacity-50"
                        >
                            {busy ? "جارٍ الحذف..." : `حذف ${candidates.length} عنصر تجريبي`}
                        </button>
                    </>
                )}
                {results.length > 0 ? (
                    <ul className="mt-4 flex flex-col gap-1 text-sm" aria-live="polite">
                        {results.map((line) => (
                            <li key={line}>{line}</li>
                        ))}
                    </ul>
                ) : null}
            </Card>
        </section>
    );
}
