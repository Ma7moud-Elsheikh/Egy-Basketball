import { Stagger } from "@/components/motion/stagger";
import { TeamCard } from "@/components/teams/team-card";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import type { StageView } from "@/types";

// Teams of the season, grouped by the groups of the first stage that has teams.
// Group headings appear only when there is more than one group.
export function CompetitionTeams({ stages }: { stages: readonly StageView[] }) {
    const stage = stages.find((item) => item.groups.some((group) => group.teams.length > 0));
    const groups = stage?.groups.filter((group) => group.teams.length > 0) ?? [];

    return (
        <section aria-labelledby="competition-teams-title">
            <SectionHeading id="competition-teams-title" title="الفرق" />

            {groups.length === 0 ? (
                <EmptyState className="mt-4" title="لم يُعلن عن الفرق بعد" />
            ) : (
                <div className="mt-4 flex flex-col gap-8">
                    {groups.map((group) => (
                        <div key={group.id}>
                            {groups.length > 1 ? (
                                <h3 className="mb-3 text-lg font-bold">{group.name}</h3>
                            ) : null}
                            <Stagger
                                as="ul"
                                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
                            >
                                {group.teams.map((team) => (
                                    <li key={team.id}>
                                        <TeamCard team={team} />
                                    </li>
                                ))}
                            </Stagger>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
