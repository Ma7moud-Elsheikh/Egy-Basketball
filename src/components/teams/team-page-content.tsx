import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SectionSkeleton } from "@/components/home/section-skeleton";
import { Skeleton } from "@/components/ui/states";
import { getTeamBySlug, getTeamCoaches, getTeamParticipations, getTeamRoster } from "@/lib/data";
import { TeamHeader } from "./team-header";
import { TeamMatches } from "./team-matches";
import { TeamPeople } from "./team-people";
import { TeamSnapshot } from "./team-snapshot";
import { TeamStatsSection } from "./team-stats";
import { TeamStandings } from "./team-standings";

// Content of the team page. It reads the route params, so the page wraps it in <Suspense>.
export async function TeamPageContent({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;

    const team = await getTeamBySlug(slug);
    if (!team) notFound();

    // The roster only contains public players (privacy rule enforced in the data layer)
    const [participations, players, coaches] = await Promise.all([
        getTeamParticipations(team.id),
        getTeamRoster(team.id),
        getTeamCoaches(team.id),
    ]);

    return (
        <>
            <TeamHeader team={team} participations={participations} />

            <div className="mt-10 flex flex-col gap-12">
                <Suspense fallback={<SectionSkeleton />}>
                    <TeamSnapshot id="team-snapshot-title" title="أداء الفريق" teamId={team.id} />
                </Suspense>
                <Suspense fallback={<SectionSkeleton />}>
                    <TeamStandings teamId={team.id} participations={participations} />
                </Suspense>
                <Suspense fallback={<SectionSkeleton cards={2} gridClassName="md:grid-cols-2" />}>
                    <TeamMatches teamId={team.id} />
                </Suspense>
                <Suspense fallback={<SectionSkeleton />}>
                    <TeamStatsSection teamId={team.id} />
                </Suspense>
                <TeamPeople players={players} coaches={coaches} />
            </div>
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function TeamPageSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="h-44 w-full rounded-panel" />
            <div className="mt-10">
                <SectionSkeleton />
            </div>
        </div>
    );
}
