"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { formatNumber } from "@/lib/format";
import type { AdminDataset } from "@/lib/admin/types";
import {
    loadRegistrationsState,
    type AcademyRequest,
} from "@/lib/admin/registrations";
import {
    clubsByRegion,
    competitionsByAgeGroup,
    competitionsByGender,
    competitionsByRegion,
    matchesByMonth,
    registrationsByAgeBand,
    registrationsByArea,
    registrationsByLevel,
    teamsByClubLink,
    topClubsByTeamCount,
    type ChartPoint,
} from "@/lib/admin/charts";

// Visual statistics for the dashboard overview, in the site identity
// (orange #f26a1b on navy). Every bar is computed from the real dataset
// or from the registrations saved on this device — no invented numbers.
// Registration counts include the clearly-labelled demo seed until the
// real backend replaces local storage.

const BAR_COLORS = ["bg-brand", "bg-amber", "bg-navy-700", "bg-brand-hover"];

function BarChart({
    title,
    points,
    emptyText,
}: {
    title: string;
    points: ChartPoint[];
    emptyText: string;
}) {
    const max = Math.max(0, ...points.map((p) => p.count));
    return (
        <Card variant="solid" className="p-4">
            <h3 className="font-display text-lg">{title}</h3>
            {points.length === 0 || max === 0 ? (
                <p className="mt-3 text-sm text-ink-muted">{emptyText}</p>
            ) : (
                <ul className="mt-4 flex flex-col gap-2">
                    {points.map((point, index) => (
                        <li key={point.label} className="flex items-center gap-2">
                            <span className="w-32 shrink-0 truncate text-sm text-ink-soft">
                                {point.label}
                            </span>
                            <span className="h-4 flex-1 overflow-hidden rounded-full bg-navy-800">
                                <span
                                    className={`block h-full rounded-full ${BAR_COLORS[index % BAR_COLORS.length]}`}
                                    style={{
                                        width: `${Math.max(2, (point.count / max) * 100)}%`,
                                    }}
                                />
                            </span>
                            <span className="w-14 shrink-0 text-left font-score text-sm tabular-nums text-ink">
                                {formatNumber(point.count)}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </Card>
    );
}

function MatchesByMonthChart({
    dataset,
    serverPoints,
}: {
    dataset: AdminDataset;
    /** Server-aggregated months (lite seed); empty = derive locally. */
    serverPoints?: ReturnType<typeof matchesByMonth>;
}) {
    const points =
        serverPoints && serverPoints.length > 0 ? serverPoints : matchesByMonth(dataset);
    const max = Math.max(0, ...points.map((p) => p.total));
    return (
        <Card variant="solid" className="p-4">
            <h3 className="font-display text-lg">المباريات عبر الشهور</h3>
            <p className="mt-1 text-sm text-ink-muted">
                البرتقالي: انتهت — الكحلي الفاتح: لسه مجدولة — الأصفر: حالات
                تانية (انسحاب/تأجيل). التواريخ كما هي مسجلة في الداتا.
            </p>
            {points.length === 0 || max === 0 ? (
                <p className="mt-3 text-sm text-ink-muted">
                    مفيش مباريات بتاريخ مسجل لسه.
                </p>
            ) : (
                <div className="mt-4 flex items-end gap-2 overflow-x-auto pb-1">
                    {points.map((point) => (
                        <div
                            key={point.month}
                            className="flex min-w-14 flex-1 flex-col items-center gap-1"
                        >
                            <span className="font-score text-sm tabular-nums text-ink">
                                {formatNumber(point.total)}
                            </span>
                            <div
                                className="flex w-8 flex-col-reverse overflow-hidden rounded-t-md bg-navy-800"
                                style={{
                                    height: `${Math.max(6, (point.total / max) * 160)}px`,
                                }}
                                title={`${point.month}: ${point.total}`}
                            >
                                <span
                                    className="block bg-brand"
                                    style={{
                                        height: `${(point.finished / point.total) * 100}%`,
                                    }}
                                />
                                <span
                                    className="block bg-navy-700"
                                    style={{
                                        height: `${(point.scheduled / point.total) * 100}%`,
                                    }}
                                />
                                <span
                                    className="block bg-amber"
                                    style={{
                                        height: `${(point.other / point.total) * 100}%`,
                                    }}
                                />
                            </div>
                            <span className="font-score text-xs tabular-nums text-ink-muted">
                                {point.month}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </Card>
    );
}

export function DashboardCharts({
    dataset,
    matchesByMonth: serverMatchesByMonth,
}: {
    dataset: AdminDataset;
    matchesByMonth?: ReturnType<typeof matchesByMonth>;
}) {
    const [academy, setAcademy] = useState<AcademyRequest[] | null>(null);

    useEffect(() => {
        let cancelled = false;
        // Device-saved registrations (demo seed + public-form submissions).
        Promise.resolve().then(() => {
            if (!cancelled) setAcademy(loadRegistrationsState().academy);
        });
        return () => {
            cancelled = true;
        };
    }, []);

    return (
        <section aria-label="إحصائيات بصرية">
            <h2 className="font-display text-2xl">إحصائيات بصرية من البيانات</h2>
            <span
                aria-hidden="true"
                className="mt-2 block h-1 w-14 rounded-full bg-brand"
            />
            <p className="mt-2 text-sm text-ink-muted">
                كل الأرقام دي محسوبة من الداتا الحالية نفسها، وبتتحدث مع أي
                تعديل في الداشبورد.
            </p>

            <div className="mt-4 grid gap-4 xl:grid-cols-2">
                <MatchesByMonthChart dataset={dataset} serverPoints={serverMatchesByMonth} />
                <BarChart
                    title="البطولات حسب المنطقة"
                    points={competitionsByRegion(dataset)}
                    emptyText="مفيش بطولات مسجلة لسه."
                />
                <BarChart
                    title="البطولات حسب الفئة العمرية"
                    points={competitionsByAgeGroup(dataset)}
                    emptyText="مفيش بطولات مسجلة لسه."
                />
                <BarChart
                    title="البطولات حسب النوع"
                    points={competitionsByGender(dataset)}
                    emptyText="مفيش بطولات مسجلة لسه."
                />
                <BarChart
                    title="الأندية حسب المنطقة المسجلة"
                    points={clubsByRegion(dataset)}
                    emptyText="مفيش أندية مسجلة لسه."
                />
                <BarChart
                    title="ربط الفرق بالأندية"
                    points={teamsByClubLink(dataset)}
                    emptyText="مفيش فرق مسجلة لسه."
                />
                <BarChart
                    title="أكتر أندية تحتها فرق"
                    points={topClubsByTeamCount(dataset)}
                    emptyText="مفيش فرق مربوطة بأندية لسه."
                />
            </div>

            <h3 className="mt-8 font-display text-xl">تسجيلات الأكاديمية</h3>
            <p className="mt-1 text-sm text-ink-muted">
                من التسجيلات المحفوظة على هذا الجهاز (فيها بيانات تجريبية
                للعرض لحد ما ييجي الباك إند الحقيقي)، من غير أي أسماء أو
                أرقام موبايل.
            </p>
            {academy === null ? (
                <p className="mt-3 text-sm text-ink-muted">جارٍ التحميل...</p>
            ) : academy.length === 0 ? (
                <EmptyState
                    className="mt-4"
                    title="مفيش تسجيلات أكاديمية لسه"
                    description="أول ما توصل طلبات تسجيل هتظهر توزيعاتها هنا حسب المنطقة والسن والمستوى."
                />
            ) : (
                <div className="mt-4 grid gap-4 xl:grid-cols-3">
                    <BarChart
                        title="حسب المنطقة"
                        points={registrationsByArea(academy)}
                        emptyText="مفيش تسجيلات لسه."
                    />
                    <BarChart
                        title="حسب السن"
                        points={registrationsByAgeBand(academy)}
                        emptyText="مفيش تسجيلات لسه."
                    />
                    <BarChart
                        title="حسب المستوى"
                        points={registrationsByLevel(academy)}
                        emptyText="مفيش تسجيلات لسه."
                    />
                </div>
            )}
        </section>
    );
}
