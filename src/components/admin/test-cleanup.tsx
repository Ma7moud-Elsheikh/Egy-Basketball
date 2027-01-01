"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import {
    TEST_CLEANUP_CONFIRM_PHRASE,
    TEST_CLEANUP_MAX_BATCH,
    scanTestCleanupCandidates,
} from "@/lib/admin/test-cleanup";
import { useAdmin } from "./admin-provider";

// Hardened cleanup for test leftovers (phase 5, 2027-01-01).
// Candidates carry a strong explicit test marker only (see
// lib/admin/test-cleanup). Nothing is pre-selected: the admin opts
// each item in from a named preview, types the confirmation phrase,
// and deletes run through the normal guarded delete — soft delete in
// DB mode, recorded in the audit log with the acting admin.

export function TestCleanup() {
    const { dataset, remove, toast } = useAdmin();
    const [busy, setBusy] = useState(false);
    const [results, setResults] = useState<string[]>([]);
    const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
    const [phrase, setPhrase] = useState("");

    const scan = useMemo(
        () =>
            dataset
                ? scanTestCleanupCandidates(dataset)
                : { candidates: [], excludedLinked: 0 },
        [dataset],
    );
    const { candidates, excludedLinked } = scan;

    const keyOf = (collection: string, id: string) => `${collection}:${id}`;
    const chosen = candidates.filter((candidate) =>
        selected.has(keyOf(candidate.collection, candidate.id)),
    );
    const overCap = chosen.length > TEST_CLEANUP_MAX_BATCH;
    const canDelete =
        !busy && chosen.length > 0 && !overCap && phrase.trim() === TEST_CLEANUP_CONFIRM_PHRASE;

    function toggle(key: string, checked: boolean) {
        setSelected((current) => {
            const next = new Set(current);
            if (checked) next.add(key);
            else next.delete(key);
            return next;
        });
    }

    async function cleanup() {
        if (!canDelete) return;
        setBusy(true);
        const log: string[] = [];
        for (const candidate of chosen) {
            const result = await remove(candidate.collection, candidate.id, candidate.name);
            log.push(
                result.ok
                    ? `اتحذف: ${candidate.collectionLabel} «${candidate.name}»`
                    : `ما اتحذفش: ${candidate.collectionLabel} «${candidate.name}» — ${result.reason ?? "سبب غير معروف"}`,
            );
            setResults([...log]);
        }
        setBusy(false);
        setSelected(new Set());
        setPhrase("");
        toast("خلص تنظيف بقايا الاختبار المختارة — راجع النتائج تحت.");
    }

    return (
        <section aria-label="تنظيف بقايا الاختبار">
            <h2 className="font-display text-2xl">تنظيف بقايا الاختبار</h2>
            <span aria-hidden="true" className="mt-2 block h-1 w-14 rounded-full bg-brand" />
            <Card variant="solid" className="mt-4 p-5">
                {candidates.length === 0 ? (
                    <p className="text-sm text-ink-soft">
                        مفيش عناصر بعلامات اختبار صريحة في البيانات الحالية.
                    </p>
                ) : (
                    <>
                        <p className="text-sm leading-7 text-ink-soft">
                            دي معاينة بس — مفيش حاجة هتتحذف غير اللي تعلّم عليها بنفسك
                            وتأكد بكتابة عبارة التأكيد. العناصر المعروضة شايلة علامات
                            اختبار صريحة بس (QA0101X7 أو اختبار 4827/7319 أو أسماء
                            الاختبار القديمة)، والحذف ناعم في قاعدة البيانات وبيتسجل
                            في سجل النشاط باسم المشرف.
                        </p>
                        {excludedLinked > 0 ? (
                            <p className="mt-2 text-sm leading-7 text-ink-soft">
                                فيه {excludedLinked} عنصر مرتبط بعناصر اختبار لكنه مش
                                معروض للحذف احتياطًا (زي مباراة فريق حقيقي ضد فريق
                                اختبار) — دي تتراجع يدويًا لو لزم.
                            </p>
                        ) : null}
                        <div className="mt-3 flex flex-wrap gap-2">
                            <button
                                type="button"
                                className="min-h-11 rounded-chip border border-line px-4 text-sm font-bold"
                                onClick={() =>
                                    setSelected(
                                        new Set(
                                            candidates.map((candidate) =>
                                                keyOf(candidate.collection, candidate.id),
                                            ),
                                        ),
                                    )
                                }
                            >
                                تعليم الكل ({candidates.length})
                            </button>
                            <button
                                type="button"
                                className="min-h-11 rounded-chip border border-line px-4 text-sm font-bold"
                                onClick={() => setSelected(new Set())}
                            >
                                إلغاء التعليم
                            </button>
                        </div>
                        <ul className="mt-3 flex flex-col gap-2 text-sm">
                            {candidates.map((candidate) => {
                                const key = keyOf(candidate.collection, candidate.id);
                                return (
                                    <li key={key}>
                                        <label className="flex min-h-11 cursor-pointer items-start gap-2 break-words">
                                            <input
                                                type="checkbox"
                                                className="mt-1 size-5 shrink-0"
                                                checked={selected.has(key)}
                                                onChange={(event) =>
                                                    toggle(key, event.target.checked)
                                                }
                                            />
                                            <span>
                                                {candidate.collectionLabel}: {candidate.name}
                                                {candidate.slug ? (
                                                    <span dir="ltr" className="text-ink-soft">
                                                        {" "}
                                                        ({candidate.slug})
                                                    </span>
                                                ) : null}
                                                <span className="block text-xs text-ink-soft">
                                                    سبب الإدراج: {candidate.reason}
                                                </span>
                                            </span>
                                        </label>
                                    </li>
                                );
                            })}
                        </ul>
                        <label className="mt-4 block text-sm font-bold">
                            اكتب «{TEST_CLEANUP_CONFIRM_PHRASE}» للتأكيد
                            <input
                                type="text"
                                value={phrase}
                                onChange={(event) => setPhrase(event.target.value)}
                                className="mt-2 min-h-11 w-full rounded-chip border border-line bg-transparent px-3"
                                autoComplete="off"
                            />
                        </label>
                        {overCap ? (
                            <p className="mt-2 text-sm font-bold text-red-600">
                                الحد الأقصى {TEST_CLEANUP_MAX_BATCH} عنصر في المرة الواحدة —
                                قلّل الاختيار.
                            </p>
                        ) : null}
                        <button
                            type="button"
                            disabled={!canDelete}
                            onClick={() => void cleanup()}
                            className="mt-4 min-h-11 rounded-chip bg-red-500 px-5 font-bold text-white disabled:opacity-50"
                        >
                            {busy
                                ? "جارٍ الحذف..."
                                : `حذف ${chosen.length} عنصر مختار`}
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
