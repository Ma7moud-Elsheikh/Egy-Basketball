"use client";

import { Fragment, useSyncExternalStore } from "react";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import {
    efficiencyPerGame,
    rankedPlayers,
    readStatsPages,
    seedStatsPages,
    shootingPct,
    type StatsPage,
} from "@/lib/stats-pages";

const columns = ["#", "اللاعب", "قميص", "لعب", "دقايق", "نقاط", "ريباوند", "أسيست", "ستيل", "بلوك", "تسجيل", "تصويب ٪", "كفاءة/ماتش", "EF", "الترتيب"] as const;

let cache: StatsPage[] | null = null;
function snapshot(): StatsPage[] {
    cache ??= readStatsPages();
    return cache;
}

// Public statistics page. Dashboard edits on this device show here
// (demo storage until the backend); otherwise the published seed.
export function StatsPageView({ slug }: { slug: string }) {
    const pages = useSyncExternalStore(
        () => () => {},
        snapshot,
        seedStatsPages,
    );
    const page = pages.find((p) => p.slug === slug) ?? pages[0];
    if (!page) return null;
    const total = page.teams.reduce((s, t) => s + t.players.length, 0);

    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            {/* NBSP between count and noun: a plain space rendered glued
                («14لاعب») in the RTL banner/heading (batch 5). */}
            <PageBanner
                image={artworkForSeed(page.slug)}
                title={page.title}
                description={`${page.teams.length} فرق · ${total} لاعب · كل فريق في جدوله · مرتبة بالكفاءة لكل مباراة (EF ÷ عدد المباريات) داخل فريقه`}
            />
            {page.teams.map((team) => {
                const rows = rankedPlayers(team);
                return (
                    <section key={team.id} aria-label={`إحصائيات ${team.name}`} className="mt-10">
                        <h2 className="flex flex-wrap items-baseline gap-x-3 rounded-panel border border-white/10 bg-navy-800 px-5 py-3 font-display text-2xl">
                            {team.name}
                            <span className="text-sm font-normal text-ink-muted">{team.players.length}&nbsp;لاعب</span>
                        </h2>
                        <div className="mt-3 overflow-x-auto rounded-panel border border-white/10 bg-navy-900/60">
                            <table className="w-full min-w-[56rem] border-collapse text-sm">
                                <thead>
                                    <tr className="bg-navy-800 text-ink">
                                        {columns.map((c) => (
                                            <th key={c} scope="col" className="whitespace-nowrap px-3 py-3 text-center font-bold">{c}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map(({ player: p, rank }, index) => (
                                        <Fragment key={p.id}>
                                            {rank === null && (index === 0 || rows[index - 1].rank !== null) ? (
                                                <tr className="bg-brand/10">
                                                    <td colSpan={columns.length} className="px-3 py-2 text-start font-bold text-brand">
                                                        أقل من 5 مباريات — مش داخل في الترتيب
                                                    </td>
                                                </tr>
                                            ) : null}
                                            <tr className="border-b border-white/5 odd:bg-white/[0.03]">
                                                {[rank ?? "—", p.name, p.jersey, p.played, p.minutes, p.points, p.rebounds, p.assists, p.steals, p.blocks, p.shooting, shootingPct(p.shooting), efficiencyPerGame(p).toFixed(1), p.efficiency, rank ?? "—"].map((cell, i) => (
                                                    <td key={i} dir={i === 1 ? "ltr" : undefined} className={`whitespace-nowrap px-3 py-2.5 text-center ${i === 1 ? "text-start font-bold text-ink" : i === 5 ? "font-bold text-brand" : i === 13 ? "font-extrabold text-emerald-300" : "text-ink-soft"}`}>
                                                        {cell}
                                                    </td>
                                                ))}
                                            </tr>
                                        </Fragment>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                );
            })}
            <p className="mt-10 leading-8 text-ink-muted">
                المصدر: {page.source}
                <br />
                آخر تحديث: {page.updatedAt}
            </p>
        </main>
    );
}
