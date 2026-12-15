import { MatchCard } from "@/components/matches/match-card";
import { SectionHeading } from "@/components/ui/section-heading";
import { getMatches } from "@/lib/data";
import { getCairoDateKey, getNow } from "@/lib/time";
import type { ID, MatchView } from "@/types";

const LIMIT = 6;

function MatchesSection({
    id,
    title,
    matches,
}: {
    id: string;
    title: string;
    matches: readonly MatchView[];
}) {
    if (matches.length === 0) return null;

    return (
        <section aria-labelledby={id}>
            <SectionHeading id={id} title={title} />
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {matches.map((match) => (
                    <MatchCard key={match.id} match={match} />
                ))}
            </div>
        </section>
    );
}

// Upcoming matches and latest results across all of the club's teams.
// An empty side hides its section; a club with no teams shows neither.
export async function ClubMatches({ teamIds }: { teamIds: readonly ID[] }) {
    // getMatches treats an empty teamIds as "no filter", so never call it without teams.
    if (teamIds.length === 0) return null;

    const today = getCairoDateKey(await getNow());

    const [upcoming, results] = await Promise.all([
        getMatches(
            {
                teamIds,
                from: today,
                // A live match is today, so it appears first (same as the team page).
                status: ["scheduled", "live"],
            },
            { limit: LIMIT },
        ),
        getMatches(
            { teamIds, status: ["finished", "forfeit", "awarded"], order: "desc" },
            { limit: LIMIT },
        ),
    ]);

    if (upcoming.items.length === 0 && results.items.length === 0) return null;

    return (
        <>
            <MatchesSection
                id="club-upcoming-title"
                title="المباريات القادمة"
                matches={upcoming.items}
            />
            <MatchesSection
                id="club-results-title"
                title="أحدث النتائج"
                matches={results.items}
            />
        </>
    );
}
