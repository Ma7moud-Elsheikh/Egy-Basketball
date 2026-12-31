import { MatchCard } from "@/components/matches/match-card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import type { MatchView } from "@/types";

type MatchListPanelProps = {
    matches: readonly MatchView[];
    emptyTitle: string;
    /** Link of the "view all matches" button, usually a filtered /matches URL. */
    viewAllHref?: string;
};

// A short list of match cards with a "view all" button, or an empty state.
// Used inside tab panels on detail pages.
export function MatchListPanel({ matches, emptyTitle, viewAllHref }: MatchListPanelProps) {
    if (matches.length === 0) return <EmptyState title={emptyTitle} />;

    return (
        <div className="flex flex-col gap-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {matches.map((match) => (
                    <MatchCard key={match.id} match={match} />
                ))}
            </div>
            {viewAllHref ? (
                <div className="flex justify-center">
                    <Button href={viewAllHref} variant="secondary">
                        عرض كل المباريات
                    </Button>
                </div>
            ) : null}
        </div>
    );
}
