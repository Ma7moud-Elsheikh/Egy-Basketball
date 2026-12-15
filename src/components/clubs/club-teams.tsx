import { Stagger } from "@/components/motion/stagger";
import { TeamCard } from "@/components/teams/team-card";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import type { TeamView } from "@/types";

// Every team the club fields (senior, age groups, A/B/C squads), each linking
// to its team page. Only teams actually linked to this club are shown.
export function ClubTeams({ teams }: { teams: readonly TeamView[] }) {
    const sorted = [...teams].sort((a, b) => a.name.localeCompare(b.name, "ar"));

    return (
        <section aria-labelledby="club-teams-title">
            <SectionHeading id="club-teams-title" title="فرق النادي" />

            {sorted.length === 0 ? (
                <EmptyState
                    className="mt-4"
                    title="لا توجد فرق مرتبطة بهذا النادي بعد"
                    description="ستظهر فرق النادي هنا فور ربطها ببياناته."
                />
            ) : (
                <Stagger as="ul" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {sorted.map((team) => (
                        <li key={team.id}>
                            {/* The club name is hidden: this page is already the club's.
                                The squad label (e.g. "فريق تحت 16") stays. */}
                            <TeamCard team={{ ...team, club: null }} />
                        </li>
                    ))}
                </Stagger>
            )}
        </section>
    );
}
