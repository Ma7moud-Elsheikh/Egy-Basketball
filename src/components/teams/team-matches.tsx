import { MatchCard } from "@/components/matches/match-card";
import { buildMatchesHref, type MatchesTab } from "@/components/matches/matches-tabs";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { getMatches, upcomingMatchFilters } from "@/lib/data";
import { getCairoDateKey, getNow } from "@/lib/time";
import type { ID, MatchView } from "@/types";

const LIMIT = 6;

function MatchesPanel({
    matches,
    emptyTitle,
    tab,
    teamId,
}: {
    matches: readonly MatchView[];
    emptyTitle: string;
    tab: MatchesTab;
    teamId: ID;
}) {
    if (matches.length === 0) return <EmptyState title={emptyTitle} />;

    return (
        <div className="flex flex-col gap-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {matches.map((match) => (
                    <MatchCard key={match.id} match={match} />
                ))}
            </div>
            <div className="flex justify-center">
                <Button href={buildMatchesHref({ tab, team: teamId })} variant="secondary">
                    عرض كل المباريات
                </Button>
            </div>
        </div>
    );
}

// Upcoming matches and results of one team, in two tabs.
export async function TeamMatches({ teamId }: { teamId: ID }) {
    const today = getCairoDateKey(await getNow());

    const [upcoming, results] = await Promise.all([
        getMatches(upcomingMatchFilters(today, { teamId }), { limit: LIMIT }),
        getMatches(
            { teamId, status: ["finished", "forfeit", "awarded", "appeal_pending"], order: "desc" },
            { limit: LIMIT },
        ),
    ]);

    const tabs: TabItem[] = [
        {
            id: "upcoming",
            label: "القادمة",
            content: (
                <MatchesPanel
                    matches={upcoming.items}
                    emptyTitle="لا توجد مباريات قادمة"
                    tab="upcoming"
                    teamId={teamId}
                />
            ),
        },
        {
            id: "results",
            label: "النتائج",
            content: (
                <MatchesPanel
                    matches={results.items}
                    emptyTitle="لا توجد نتائج بعد"
                    tab="results"
                    teamId={teamId}
                />
            ),
        },
    ];

    return (
        <section aria-labelledby="team-matches-title">
            <SectionHeading id="team-matches-title" title="المباريات" />
            <Tabs className="mt-4" tabs={tabs} label="مباريات الفريق" />
        </section>
    );
}
