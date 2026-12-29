import { Stagger } from "@/components/motion/stagger";
import { TeamCard } from "@/components/teams/team-card";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import type { StageView, Team } from "@/types";

// Teams of the season across ALL stages (2026-12-29: the section read
// only the first stage and could render empty while teams existed in
// another stage). Same team imported twice with a name variant
// («الترام» / «الترام السكندري») shows once; records are not merged.
export function CompetitionTeams({ stages }: { stages: readonly StageView[] }) {
    const byName = new Map<string, Team>();
    for (const stage of stages) {
        for (const group of stage.groups) {
            for (const team of group.teams) {
                const key = team.name.replace(/\s+السكندري$/, "").trim();
                if (!byName.has(key)) byName.set(key, team);
            }
        }
    }
    const teams = [...byName.values()].sort((a, b) =>
        a.name.localeCompare(b.name, "ar", { numeric: true }),
    );

    return (
        <section aria-labelledby="competition-teams-title">
            <SectionHeading id="competition-teams-title" title="الفرق" />
            {teams.length === 0 ? (
                <EmptyState className="mt-4" title="لم يُعلن عن الفرق بعد" />
            ) : (
                <Stagger as="ul" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {teams.map((team) => (
                        <li key={team.id}>
                            <TeamCard team={team} />
                        </li>
                    ))}
                </Stagger>
            )}
        </section>
    );
}
