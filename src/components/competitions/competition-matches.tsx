import { MatchCard } from "@/components/matches/match-card";
import { buildMatchesHref, type MatchesTab } from "@/components/matches/matches-tabs";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { getMatches } from "@/lib/data";
import { getCairoDateKey, getNow } from "@/lib/time";
import type { ID, MatchView } from "@/types";

const LIMIT = 6;

type CompetitionMatchesProps = {
    competitionId: ID;
    seasonId: ID;
};

function MatchesPanel({
    matches,
    emptyTitle,
    tab,
    competitionId,
}: {
    matches: readonly MatchView[];
    emptyTitle: string;
    tab: MatchesTab;
    competitionId: ID;
}) {
    if (matches.length === 0) return <EmptyState title={emptyTitle} />;

    return (
        <div className="flex flex-col gap-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {matches.map((match) => (
                    <MatchCard key={match.id} match={match} showCompetition={false} />
                ))}
            </div>
            <div className="flex justify-center">
                <Button
                    href={buildMatchesHref({ tab, competition: competitionId })}
                    variant="secondary"
                >
                    عرض كل المباريات
                </Button>
            </div>
        </div>
    );
}

// Upcoming matches and results of one competition season, in two tabs.
export async function CompetitionMatches({ competitionId, seasonId }: CompetitionMatchesProps) {
    const today = getCairoDateKey(await getNow());

    const [upcoming, results] = await Promise.all([
        getMatches(
            {
                competitionId,
                seasonId,
                from: today,
                // A live match is today, so it appears first. Postponed and cancelled ones stay visible too.
                status: ["scheduled", "live", "postponed", "cancelled"],
            },
            { limit: LIMIT },
        ),
        getMatches(
            { competitionId, seasonId, status: ["finished", "forfeit", "awarded", "appeal_pending"], order: "desc" },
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
                    competitionId={competitionId}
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
                    competitionId={competitionId}
                />
            ),
        },
    ];

    return (
        <section aria-labelledby="competition-matches-title">
            <SectionHeading id="competition-matches-title" title="المباريات" />
            <Tabs className="mt-4" tabs={tabs} label="مباريات البطولة" />
        </section>
    );
}
