import { StandingsTable } from "@/components/standings/standings-table";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { getStandings } from "@/lib/data";
import type { ID, StageView, StandingView } from "@/types";

type CompetitionStandingsProps = {
    competitionName: string;
    stages: readonly StageView[];
};

// Standings of every stage that has a table. Knockout stages have no standings.
// A stage with several groups gets one tab per group.
export async function CompetitionStandings({ competitionName, stages }: CompetitionStandingsProps) {
    const standingStages = stages
        .filter((stage) => stage.type !== "knockout")
        .map((stage) => ({
            ...stage,
            groups: stage.groups.filter((group) => group.teams.length > 0),
        }))
        .filter((stage) => stage.groups.length > 0);

    const allGroups = standingStages.flatMap((stage) => stage.groups);
    const results = await Promise.all(allGroups.map((group) => getStandings(group.id)));
    const standingsByGroup = new Map<ID, StandingView[]>(
        allGroups.map((group, index) => [group.id, results[index]]),
    );

    return (
        <section aria-labelledby="standings-title">
            <SectionHeading id="standings-title" title="الترتيب" />

            {standingStages.length === 0 ? (
                <EmptyState className="mt-4" title="لا يوجد ترتيب لعرضه حالياً" />
            ) : (
                <div className="mt-4 flex flex-col gap-8">
                    {standingStages.map((stage) => {
                        const panels: TabItem[] = stage.groups.map((group) => ({
                            id: group.id,
                            label: group.name,
                            content: (
                                <StandingsTable
                                    rows={standingsByGroup.get(group.id) ?? []}
                                    caption={`${competitionName} - ${stage.name} - ${group.name}`}
                                    group={group}
                                    scoringRules={stage.scoringRules}
                                />
                            ),
                        }));

                        return (
                            <div key={stage.id}>
                                {standingStages.length > 1 ? (
                                    <h3 className="mb-3 text-lg font-bold">{stage.name}</h3>
                                ) : null}
                                {panels.length === 1 ? (
                                    panels[0].content
                                ) : (
                                    <Tabs tabs={panels} label={`مجموعات ${stage.name}`} />
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
