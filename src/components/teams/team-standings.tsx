import Link from "next/link";
import { StandingsTable } from "@/components/standings/standings-table";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import { getStandings } from "@/lib/data";
import { routes } from "@/lib/routes";
import type { ID, TeamParticipationView } from "@/types";

const MAX_TABLES = 3;

type TeamStandingsProps = {
    teamId: ID;
    participations: readonly TeamParticipationView[];
};

// Standings of the group(s) the team plays in during its current season
// (or its newest season when none is current). Knockout stages have no table.
export async function TeamStandings({ teamId, participations }: TeamStandingsProps) {
    const current = participations.filter((item) => item.season.isCurrent);
    const chosen = (current.length > 0 ? current : participations.slice(0, 1))
        .filter((item) => item.stage.type !== "knockout")
        .slice(0, MAX_TABLES);

    const tables = await Promise.all(chosen.map((item) => getStandings(item.group.id)));

    return (
        <section aria-labelledby="team-standings-title">
            <SectionHeading id="team-standings-title" title="الترتيب" />

            {chosen.length === 0 ? (
                <EmptyState className="mt-4" title="لا يوجد ترتيب لعرضه حالياً" />
            ) : (
                <div className="mt-4 flex flex-col gap-8">
                    {chosen.map((item, index) => (
                        <div key={item.id}>
                            <h3 className="mb-3 font-bold">
                                <Link
                                    href={routes.competition(item.competition.slug)}
                                    className="underline-offset-4 hover:text-brand hover:underline"
                                >
                                    {item.competition.name}
                                </Link>
                                {" · "}
                                {item.group.name}
                            </h3>
                            <StandingsTable
                                rows={tables[index]}
                                caption={`${item.competition.name} - ${item.group.name}`}
                                highlightTeamId={teamId}
                                group={item.group}
                                scoringRules={item.stage.scoringRules}
                            />
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
