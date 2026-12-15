import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SectionSkeleton } from "@/components/home/section-skeleton";
import { Skeleton } from "@/components/ui/states";
import { getClubBySlug } from "@/lib/data";
import { ClubHeader } from "./club-header";
import { ClubMatches } from "./club-matches";
import { ClubNews } from "./club-news";
import { ClubTeams } from "./club-teams";

// Content of the club page. It reads the route params, so the page wraps it in <Suspense>.
export async function ClubPageContent({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;

    const club = await getClubBySlug(slug);
    if (!club) notFound();

    return (
        <>
            <ClubHeader club={club} />

            <div className="mt-10 flex flex-col gap-12">
                <ClubTeams teams={club.teams} />
                <Suspense fallback={<SectionSkeleton cards={2} gridClassName="md:grid-cols-2" />}>
                    <ClubMatches teamIds={club.teams.map((team) => team.id)} />
                </Suspense>
                <Suspense fallback={<SectionSkeleton />}>
                    <ClubNews clubId={club.id} />
                </Suspense>
            </div>
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function ClubPageSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="h-44 w-full rounded-panel" />
            <div className="mt-10">
                <SectionSkeleton />
            </div>
        </div>
    );
}
