import Link from "next/link";
import { Stagger } from "@/components/motion/stagger";
import { SectionHeading } from "@/components/ui/section-heading";
import { getLiveMatches } from "@/lib/data";
import { getPeriodLabel } from "@/lib/labels";
import { routes } from "@/lib/routes";

// A compact strip of the matches being played right now.
// It renders nothing at all when no match is live.
export async function LiveNow() {
    const matches = await getLiveMatches();

    if (matches.length === 0) return null;

    return (
        <section aria-labelledby="live-now-title" className="mt-10">
            <SectionHeading
                id="live-now-title"
                title="مباشر الآن"
                href={routes.matches}
                linkLabel="كل المباريات"
                leading={
                    <span className="relative flex size-3" aria-hidden="true">
                        <span className="absolute inline-flex size-full animate-ping rounded-full bg-status-live opacity-60" />
                        <span className="relative inline-flex size-3 rounded-full bg-status-live" />
                    </span>
                }
            />

            <Stagger className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {matches.map((match) => (
                    <Link
                        key={match.id}
                        href={routes.match(match.id)}
                        className="glass rounded-card flex min-h-14 items-center gap-3 px-4 py-3 ring-1 ring-status-live/40 transition-colors hover:bg-white/10"
                    >
                        <span
                            title={`${match.homeTeam.name} ضد ${match.awayTeam.name}`}
                            className="min-w-0 flex-1 line-clamp-2 break-words font-medium"
                        >
                            {match.homeTeam.name} ضد {match.awayTeam.name}
                        </span>
                        <span className="font-score text-xl font-bold">
                            {match.homeScore} - {match.awayScore}
                        </span>
                        <span className="shrink-0 text-sm text-status-live">
                            {getPeriodLabel(match.period)}
                        </span>
                    </Link>
                ))}
            </Stagger>
        </section>
    );
}
