"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { formatNumber, formatShortDate, formatMatchTime } from "@/lib/format";
import { matchStatusLabels } from "@/lib/labels";
import { countMatchStatuses } from "@/lib/match-status-counts";
import type { ActivityEntry } from "@/lib/admin/types";
import { VisitorCounter } from "@/components/layout/visitor-counter";
import { useAdmin } from "./admin-provider";
import { DashboardCharts } from "./charts";
import { ConfirmDialog, PageHeader } from "./ui";

// Overview: dataset counts, latest activity and the reset/refetch action.

const COLLECTION_LABELS: Record<string, string> = {
    governorates: "المحافظات",
    competitions: "البطولات",
    seasons: "المواسم",
    stages: "المراحل",
    groups: "المجموعات",
    participations: "المشاركات",
    clubs: "الأندية",
    teams: "الفرق",
    venues: "الملاعب",
    matches: "المباريات",
    newsCategories: "تصنيفات الأخبار",
    news: "الأخبار",
};

const ACTION_LABELS: Record<string, string> = {
    create: "إضافة",
    created: "إضافة",
    add: "إضافة",
    update: "تعديل",
    updated: "تعديل",
    edit: "تعديل",
    upsert: "حفظ",
    delete: "حذف",
    deleted: "حذف",
    remove: "حذف",
    reset: "إعادة تعيين",
};

/** Render an activity entry without assuming more than the contract. */
function activityText(entry: ActivityEntry): { title: string; when: string | null } {
    const record = entry as unknown as Record<string, unknown>;
    const pick = (...keys: string[]): string | null => {
        for (const key of keys) {
            const value = record[key];
            if (typeof value === "string" && value.trim()) return value;
        }
        return null;
    };

    const message = pick("message", "description", "summary");
    const label = pick("label", "entityLabel", "name", "title");
    const action = pick("action", "type", "kind");
    const collection = pick("collection");
    const when = pick("at", "createdAt", "timestamp", "time");

    const title =
        message ??
        [
            action ? (ACTION_LABELS[action] ?? action) : null,
            collection ? (COLLECTION_LABELS[collection] ?? collection) : null,
            label ? `«${label}»` : null,
        ]
            .filter(Boolean)
            .join(" ") ??
        "نشاط محلي";

    return { title: title || "نشاط محلي", when };
}

export function OverviewScreen() {
    const { dataset, activity, mode, reset, toast, counts, matchStatusCounts, matchesByMonth } =
        useAdmin();
    const [confirmingReset, setConfirmingReset] = useState(false);

    if (!dataset) return null;

    // Lite seed (Stage 4): counts/status come from server COUNT(*)s;
    // local mode derives them from the full dataset as before.
    const statusCounts =
        typeof matchStatusCounts.total === "number"
            ? {
                  live: matchStatusCounts.live ?? 0,
                  upcoming: matchStatusCounts.upcoming ?? 0,
                  finished: matchStatusCounts.finished ?? 0,
                  awaitingResult: matchStatusCounts.awaitingResult ?? 0,
                  total: matchStatusCounts.total,
              }
            : countMatchStatuses(dataset.matches);
    const total = (collection: keyof typeof dataset) =>
        counts?.[collection] ?? dataset[collection].length;

    const stats: { label: string; value: number; href?: string }[] = [
        { label: "المباريات", value: total("matches"), href: "/admin/matches" },
        {
            label: "البطولات",
            value: total("competitions"),
            href: "/admin/competitions",
        },
        { label: "المواسم", value: total("seasons"), href: "/admin/competitions" },
        { label: "المراحل", value: total("stages"), href: "/admin/competitions" },
        { label: "المجموعات", value: total("groups"), href: "/admin/competitions" },
        {
            label: "المشاركات",
            value: total("participations"),
            href: "/admin/competitions",
        },
        { label: "الأندية", value: total("clubs"), href: "/admin/clubs" },
        { label: "الفرق", value: total("teams"), href: "/admin/clubs" },
        { label: "الملاعب", value: total("venues"), href: "/admin/venues" },
        { label: "الأخبار", value: total("news"), href: "/admin/news" },
        { label: "المحافظات", value: total("governorates") },
    ];

    // Activity is stored newest first (see ActivityEntry in the core types).
    const recentActivity = activity.slice(0, 15);

    function confirmReset() {
        reset();
        setConfirmingReset(false);
        toast("رجعنا لبيانات الموقع الأصلية واتمسحت كل التعديلات المحلية.", "info");
    }

    const isDatabase = mode === "database";

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="النظرة العامة"
                description={
                    isDatabase
                        ? "ملخص بيانات Egy Basketball كما هي في قاعدة البيانات، مع آخر التعديلات المسجلة فيها."
                        : "ملخص بيانات Egy Basketball كما هي معروضة في وضع العرض المحلي، مع آخر التعديلات اللي اتعملت على هذا الجهاز."
                }
                action={
                    isDatabase ? (
                        <Button variant="secondary" onClick={reset}>
                            إعادة جلب البيانات من القاعدة
                        </Button>
                    ) : (
                        <Button
                            variant="secondary"
                            onClick={() => setConfirmingReset(true)}
                        >
                            إعادة تعيين البيانات
                        </Button>
                    )
                }
            />
            <VisitorCounter readOnly />

            <section aria-label="أعداد البيانات">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                    {stats.map((stat) => {
                        const content = (
                            <>
                                <span className="block font-score text-3xl font-bold tabular-nums text-brand">
                                    {formatNumber(stat.value)}
                                </span>
                                <span className="mt-1 block text-sm text-ink-muted">
                                    {stat.label}
                                </span>
                            </>
                        );
                        return stat.href ? (
                            <Link
                                key={stat.label}
                                href={stat.href}
                                className="surface-solid rounded-card p-4 transition-colors hover:border-brand/50"
                            >
                                {content}
                            </Link>
                        ) : (
                            <div
                                key={stat.label}
                                className="surface-solid rounded-card p-4"
                            >
                                {content}
                            </div>
                        );
                    })}
                </div>
                <p className="mt-4 text-sm text-ink-muted">
                    حالة المباريات: {matchStatusLabels.live}{" "}
                    <span className="font-score tabular-nums text-ink">
                        {formatNumber(statusCounts.live)}
                    </span>{" "}
                    — {matchStatusLabels.scheduled}{" "}
                    <span className="font-score tabular-nums text-ink">
                        {formatNumber(statusCounts.upcoming)}
                    </span>{" "}
                    — {matchStatusLabels.finished}{" "}
                    <span className="font-score tabular-nums text-ink">
                        {formatNumber(statusCounts.finished)}
                    </span>{" "}
                    — بانتظار النتيجة{" "}
                    <span className="font-score tabular-nums text-ink">
                        {formatNumber(statusCounts.awaitingResult)}
                    </span>{" "}
                    (الإجمالي{" "}
                    <span className="font-score tabular-nums text-ink">
                        {formatNumber(statusCounts.total)}
                    </span>
                    )
                </p>
            </section>

            <DashboardCharts dataset={dataset} matchesByMonth={matchesByMonth} />

            <section aria-label={isDatabase ? "آخر النشاط في قاعدة البيانات" : "آخر النشاط المحلي"}>
                <h2 className="font-display text-2xl">
                    {isDatabase ? "آخر النشاط في قاعدة البيانات" : "آخر النشاط المحلي"}
                </h2>
                <span
                    aria-hidden="true"
                    className="mt-2 block h-1 w-14 rounded-full bg-brand"
                />
                {recentActivity.length === 0 ? (
                    <EmptyState
                        className="mt-4"
                                                title={
                            isDatabase
                                ? "لسه مفيش تعديلات مسجلة في قاعدة البيانات"
                                : "لسه مفيش تعديلات محلية"
                        }
                        description={
                            isDatabase
                                ? "أي إضافة أو تعديل أو حذف هتعمله في الداشبورد هيتسجل هنا من سجل نشاط قاعدة البيانات."
                                : "أي إضافة أو تعديل أو حذف هتعمله في الداشبورد هيظهر هنا، وبيفضل محفوظ على هذا الجهاز فقط."
                        }
                    />
                ) : (
                    <Card variant="solid" className="mt-4 overflow-hidden">
                        <ul className="divide-y divide-white/5">
                            {recentActivity.map((entry, index) => {
                                const { title, when } = activityText(entry);
                                return (
                                    <li
                                        key={index}
                                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                                    >
                                        <span className="min-w-0 break-words">
                                            {title}
                                        </span>
                                        {when ? (
                                            <span className="shrink-0 text-sm text-ink-muted">
                                                {formatShortDate(when)} —{" "}
                                                {formatMatchTime(when)}
                                            </span>
                                        ) : null}
                                    </li>
                                );
                            })}
                        </ul>
                    </Card>
                )}
            </section>

            {confirmingReset ? (
                <ConfirmDialog
                    title="إعادة تعيين البيانات؟"
                    description={
                        <p>
                            كل الإضافات والتعديلات والحذف اللي اتعملت في وضع
                            العرض المحلي على هذا الجهاز هتتمسح نهائيًا،
                            والداشبورد هيرجع لبيانات الموقع الأصلية. الخطوة دي
                            مش ممكن التراجع عنها.
                        </p>
                    }
                    confirmLabel="أيوه، أعد التعيين"
                    onConfirm={confirmReset}
                    onCancel={() => setConfirmingReset(false)}
                />
            ) : null}
        </div>
    );
}
