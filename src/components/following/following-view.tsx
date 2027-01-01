"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MatchCard } from "@/components/matches/match-card";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/section-heading";
import { CardSkeleton, EmptyState } from "@/components/ui/states";
import { TeamLogo } from "@/components/ui/team-logo";
import { routes } from "@/lib/routes";
import type { MatchView } from "@/types";
import { useFollows } from "./use-follows";

type FollowingData = {
    upcoming: MatchView[];
    recent: MatchView[];
};

/**
 * «متابعاتي»: upcoming matches and latest results of the teams/clubs this
 * device follows. Follows are stored locally (no account yet); match data
 * comes from /api/following using the followed slugs.
 */
export function FollowingView() {
    const { follows, ready, toggle } = useFollows();
    const [result, setResult] = useState<{ key: string; data: FollowingData } | null>(null);
    const [failedKey, setFailedKey] = useState<string | null>(null);

    const teamSlugs = follows.filter((item) => item.kind === "team").map((item) => item.slug);
    const clubSlugs = follows.filter((item) => item.kind === "club").map((item) => item.slug);
    const key = `${teamSlugs.join(",")}|${clubSlugs.join(",")}`;

    useEffect(() => {
        if (!ready) return;
        if (teamSlugs.length === 0 && clubSlugs.length === 0) return;
        const controller = new AbortController();
        const params = new URLSearchParams();
        if (teamSlugs.length > 0) params.set("teams", teamSlugs.join(","));
        if (clubSlugs.length > 0) params.set("clubs", clubSlugs.join(","));
        fetch(`/api/following?${params.toString()}`, { signal: controller.signal })
            .then(async (response) => {
                if (!response.ok) throw new Error("following request failed");
                setResult({ key, data: (await response.json()) as FollowingData });
            })
            .catch(() => {
                if (!controller.signal.aborted) setFailedKey(key);
            });
        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready, key]);

    if (!ready) {
        return (
            <div aria-hidden="true" className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <CardSkeleton />
                <CardSkeleton />
                <CardSkeleton />
            </div>
        );
    }

    const data = result?.key === key ? result.data : null;
    const failed = failedKey === key;

    if (follows.length === 0) {
        return (
            <EmptyState
                className="mt-8"
                title="لسه ما تابعتش أي فريق أو نادي"
                description="ادخل صفحة أي فريق أو نادي واضغط «تابع»، وهتلاقي مبارياته القادمة وآخر نتائجه هنا. المتابعة بتتحفظ على جهازك بس، من غير حساب."
                action={
                    <div className="flex flex-wrap justify-center gap-2">
                        <Button href={routes.clubs}>تصفح الأندية</Button>
                        <Button href={routes.teams} variant="secondary">
                            تصفح الفرق
                        </Button>
                    </div>
                }
            />
        );
    }

    return (
        <div className="mt-8 flex flex-col gap-12">
            <section aria-labelledby="following-list-title">
                <SectionHeading id="following-list-title" title="اللي بتتابعهم" />
                <ul className="mt-4 flex flex-wrap gap-2">
                    {follows.map((item) => (
                        <li
                            key={`${item.kind}-${item.id}`}
                            className="surface-solid flex min-h-11 items-center gap-2 rounded-chip py-1 pe-2 ps-4"
                        >
                            <Link
                                href={
                                    item.kind === "club"
                                        ? routes.club(item.slug)
                                        : routes.team(item.slug)
                                }
                                className="flex items-center gap-2 font-medium underline-offset-4 hover:underline"
                            >
                                <TeamLogo team={{ name: item.name }} className="size-7" />
                                {item.name}
                            </Link>
                            <span className="text-xs text-ink-muted">
                                {item.kind === "club" ? "نادي" : "فريق"}
                            </span>
                            <button
                                type="button"
                                aria-label={`إلغاء متابعة ${item.name}`}
                                onClick={() => toggle(item)}
                                className="flex size-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-white/10 hover:text-ink"
                            >
                                ×
                            </button>
                        </li>
                    ))}
                </ul>
                <p className="mt-3 text-sm text-ink-muted">
                    المتابعة محفوظة على جهازك بس، من غير حساب.
                </p>
            </section>

            {failed ? (
                <EmptyState
                    title="حصلت مشكلة في تحميل المباريات"
                    description="جرّب تحديث الصفحة."
                />
            ) : data === null ? (
                <div aria-hidden="true" className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    <CardSkeleton />
                    <CardSkeleton />
                    <CardSkeleton />
                </div>
            ) : (
                <>
                    <section aria-labelledby="following-upcoming-title">
                        <SectionHeading id="following-upcoming-title" title="المباريات القادمة" />
                        {data.upcoming.length === 0 ? (
                            <EmptyState
                                className="mt-4"
                                title="لا توجد مباريات قادمة لفرقك"
                                description="أول ما تتحدد مباريات جديدة هتظهر هنا."
                            />
                        ) : (
                            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                                {data.upcoming.map((match) => (
                                    <MatchCard key={match.id} match={match} />
                                ))}
                            </div>
                        )}
                    </section>

                    <section aria-labelledby="following-recent-title">
                        <SectionHeading id="following-recent-title" title="آخر النتائج" />
                        {data.recent.length === 0 ? (
                            <EmptyState
                                className="mt-4"
                                title="لا توجد نتائج مسجلة لفرقك بعد"
                            />
                        ) : (
                            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                                {data.recent.map((match) => (
                                    <MatchCard key={match.id} match={match} />
                                ))}
                            </div>
                        )}
                    </section>
                </>
            )}
        </div>
    );
}
