import { ShareButton } from "@/components/share/share-button";
import { StandingsTable } from "@/components/standings/standings-table";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { getStandings } from "@/lib/data";
import { routes } from "@/lib/routes";
import { getFeaturedCompetition } from "./competition-overviews";

// Standings of the featured competition. When it has several groups,
// each group gets its own tab. Only the groups of the first stage are shown here;
// the other stages live on the competition page.
export async function StandingsSection() {
    const featured = await getFeaturedCompetition();
    const stage = featured?.stages.find((item) =>
        item.groups.some((group) => group.teams.length > 0),
    );

    if (!featured || !stage) {
        return (
            <section aria-labelledby="standings-title">
                <SectionHeading id="standings-title" title="الترتيب" />
                <EmptyState className="mt-4" title="لا يوجد ترتيب لعرضه حالياً" />
            </section>
        );
    }

    const groups = stage.groups.filter((group) => group.teams.length > 0);
    const standingsByGroup = await Promise.all(groups.map((group) => getStandings(group.id)));

    const panels: TabItem[] = groups.map((group, index) => ({
        id: group.id,
        label: group.name,
        content: (
            <StandingsTable
                rows={standingsByGroup[index]}
                caption={`${featured.competition.name} - ${group.name}`}
                group={group}
                scoringRules={stage.scoringRules}
            />
        ),
    }));

    return (
        <section aria-labelledby="standings-title">
            <SectionHeading
                id="standings-title"
                title="الترتيب"
                href={routes.competition(featured.competition.slug)}
                linkLabel="عرض الترتيب الكامل"
            />
            <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-ink-muted">{featured.competition.name}</p>
                {standingsByGroup[0]?.length > 0 ? (
                    <ShareButton
                        payload={{
                            kind: "leader",
                            competition: featured.competition.name,
                            groupLabel: groups[0].name,
                            rows: standingsByGroup[0].slice(0, 5).map((row) => ({
                                rank: row.rank,
                                teamName: row.team.name,
                                points: row.leaguePoints,
                            })),
                        }}
                        shareText={`ترتيب ${featured.competition.name} — Egy Basketball`}
                    />
                ) : null}
            </div>

            <div className="mt-4">
                {panels.length === 1 ? (
                    panels[0].content
                ) : (
                    <Tabs tabs={panels} label="مجموعات الترتيب" />
                )}
            </div>
        </section>
    );
}
