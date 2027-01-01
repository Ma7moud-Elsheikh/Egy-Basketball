import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SectionSkeleton } from "@/components/home/section-skeleton";
import { Card } from "@/components/ui/card";
import { ShareLinkButton } from "@/components/share/share-link-button";
import { PageBanner } from "@/components/ui/page-banner";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { competitionDetailBanner } from "@/lib/cinematic-banners";
import { getCompetitionDetails } from "@/lib/data";
import { getCompetitionFactLabels } from "@/lib/labels";
import { firstParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { CompetitionMatches } from "./competition-matches";
import { CompetitionStandings } from "./competition-standings";
import { CompetitionTeams } from "./competition-teams";

type CompetitionViewProps = {
    params: Promise<{ slug: string }>;
    searchParams: Promise<SearchParams>;
};

// Content of the competition page. It reads the route and the URL, so the page wraps it in <Suspense>.
export async function CompetitionView({ params, searchParams }: CompetitionViewProps) {
    const { slug } = await params;
    const query = await searchParams;

    // An unknown season in the URL falls back to the current (or newest) one
    const details = await getCompetitionDetails(slug, firstParam(query.season));
    if (!details) notFound();

    const { competition, seasons, season, stages } = details;

    return (
        <>
            <PageBanner
                image={competitionDetailBanner(competition)}
                title={competition.name}
                description={competition.description ?? undefined}
            >
                <div className="mt-4 flex flex-wrap items-center gap-2">
                    {getCompetitionFactLabels(competition).map((label) => (
                        <span
                            key={label}
                            className="rounded-chip bg-white/10 px-3 py-1 text-sm text-ink-muted"
                        >
                            {label}
                        </span>
                    ))}
                    {/* The season badge is always in the banner, even with a
                        single season (phase 4: it only appeared as a switcher
                        when several seasons existed). */}
                    {season ? (
                        <span className="rounded-chip bg-brand/15 px-3 py-1 text-sm font-bold text-brand">
                            موسم <span dir="ltr">{season.label}</span>
                        </span>
                    ) : null}
                    <ShareLinkButton shareText={`${competition.name} — Egy Basketball`} />
                </div>
            </PageBanner>

            {seasons.length > 1 ? (
                <nav aria-label="المواسم" className="mt-6 flex flex-wrap items-center gap-2">
                    <span className="text-sm text-ink-muted">الموسم:</span>
                    {seasons.map((item) => {
                        const active = item.id === season?.id;

                        return (
                            <Link
                                key={item.id}
                                href={`${routes.competition(competition.slug)}?season=${encodeURIComponent(item.id)}`}
                                aria-current={active ? "page" : undefined}
                                scroll={false}
                                dir="ltr"
                                className={`inline-flex min-h-11 items-center rounded-chip px-4 font-medium transition-colors ${
                                    active
                                        ? "bg-brand text-navy-900"
                                        : "bg-white/10 text-ink hover:bg-white/15"
                                }`}
                            >
                                {item.label}
                            </Link>
                        );
                    })}
                </nav>
            ) : null}

            {!season ? (
                <EmptyState
                    className="mt-10"
                    title="لا توجد مواسم بعد"
                    description="سيتم الإعلان عن موسم هذه البطولة قريباً."
                />
            ) : (
                /* No hasTeams gate (phase 4): standings, matches and teams
                   each render with their own empty state, so a season with
                   matches or notes but no teams yet is not blanked out. */
                <div className="mt-10 flex flex-col gap-12">
                    <Suspense fallback={<SectionSkeleton />}>
                        <CompetitionStandings competitionName={competition.name} stages={stages} />
                    </Suspense>
                    <Suspense
                        fallback={<SectionSkeleton cards={2} gridClassName="md:grid-cols-2" />}
                    >
                        <CompetitionMatches competitionId={competition.id} seasonId={season.id} />
                    </Suspense>
                    <CompetitionTeams stages={stages} />
                </div>
            )}
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function CompetitionSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="h-44 w-full rounded-panel" />
            <Card className="mt-10 h-48" />
        </div>
    );
}
