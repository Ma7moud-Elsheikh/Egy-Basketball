import { Stagger } from "@/components/motion/stagger";
import { TeamCard } from "@/components/teams/team-card";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import type { StageView } from "@/types";
import { groupSeasonTeams } from "./competition-utils";

// Participating teams of the season, grouped under their stage and group
// with the total count (phase 4). De-duplication is by team id, never by
// name, and every card carries its «المرحلة · المجموعة» context so
// same-named teams are told apart instead of silently merged.
export function CompetitionTeams({ stages }: { stages: readonly StageView[] }) {
    const { total, sections } = groupSeasonTeams(stages);

    return (
        <section aria-labelledby="competition-teams-title">
            <SectionHeading
                id="competition-teams-title"
                title={total > 0 ? `الفرق المشاركة (${total})` : "الفرق المشاركة"}
            />
            {total === 0 ? (
                <EmptyState className="mt-4" title="لم يُعلن عن الفرق بعد" />
            ) : (
                <div className="mt-4 flex flex-col gap-8">
                    {sections.map(({ stage, groups }) => (
                        <div key={stage.id}>
                            <h3 className="mb-3 text-lg font-bold">{stage.name}</h3>
                            <div className="flex flex-col gap-6">
                                {groups.map(({ group, entries }) => (
                                    <div key={group.id}>
                                        <h4 className="mb-2 text-base font-bold text-ink-soft">
                                            {group.name}
                                        </h4>
                                        <Stagger
                                            as="ul"
                                            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
                                        >
                                            {entries.map(({ team, contextLabel }) => (
                                                <li key={team.id} className="h-full">
                                                    <TeamCard
                                                        team={{ ...team, contextLabel }}
                                                        className="h-full"
                                                    />
                                                </li>
                                            ))}
                                        </Stagger>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
