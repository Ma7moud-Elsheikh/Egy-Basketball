import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MatchDetails, MatchDetailsSkeleton } from "@/components/matches/match-details";
import { MatchStructuredData } from "@/components/seo/page-structured-data";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { getMatchById } from "@/lib/data";
import { formatFullDate, formatMatchTime } from "@/lib/format";
import { routes } from "@/lib/routes";
import { buildMetadata, notFoundMetadata } from "@/lib/seo";

export async function generateMetadata({
    params,
}: {
    params: Promise<{ id: string }>;
}): Promise<Metadata> {
    const { id } = await params;

    const match = await getMatchById(id);
    if (!match) return notFoundMetadata();

    const teams = `${match.homeTeam.name} ضد ${match.awayTeam.name}`;
    const description =
        match.status === "finished" && match.homeScore !== null && match.awayScore !== null
            ? `النتيجة النهائية: ${match.homeTeam.name} ${match.homeScore} - ${match.awayScore} ${match.awayTeam.name} في ${match.competition.name}.`
            : match.startsAtIsDateOnly
              ? `${teams} في ${match.competition.name}، ${formatFullDate(match.startsAt)}.`
              : `${teams} في ${match.competition.name}، ${formatFullDate(match.startsAt)} الساعة ${formatMatchTime(match.startsAt)}.`;

    return buildMetadata({ title: teams, description, path: routes.match(match.id) });
}

// The route params are passed down as a promise and read inside <Suspense>,
// so the back link below can be prerendered while the match streams in.
export default function MatchPage({ params }: { params: Promise<{ id: string }> }) {
    return (
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
            <Link
                href={routes.matches}
                className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-brand"
            >
                {/* The "forward" arrow turned around points back in a right-to-left layout */}
                <ArrowLeftIcon className="size-4 rotate-180" />
                العودة إلى المباريات
            </Link>

            <Suspense fallback={<MatchDetailsSkeleton />}>
                <MatchDetails params={params} />
            </Suspense>

            <Suspense fallback={null}>
                <MatchStructuredData params={params} />
            </Suspense>
        </main>
    );
}
