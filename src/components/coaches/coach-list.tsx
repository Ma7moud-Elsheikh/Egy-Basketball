import Link from "next/link";
import { Card } from "@/components/ui/card";
import { TeamLogo } from "@/components/ui/team-logo";
import { coachRoleLabels } from "@/lib/labels";
import { routes } from "@/lib/routes";
import type { CoachView } from "@/types";

type CoachListProps = {
    coaches: readonly CoachView[];
    /** Show the team and season under each name. Turn it on for lists that mix teams. */
    showTeam?: boolean;
};

// A list of coaches with their role. Coaches have no photos either.
export function CoachList({ coaches, showTeam = false }: CoachListProps) {
    return (
        <Card variant="solid" className="overflow-hidden">
            <ul>
                {coaches.map((coach) => (
                    <li key={coach.id} className="border-t border-white/10 first:border-t-0">
                        <Link
                            href={routes.coach(coach.personId)}
                            className="flex min-h-14 items-center gap-4 px-5 py-3 transition-colors hover:bg-white/5"
                        >
                            <TeamLogo team={{ name: coach.fullName }} className="size-10" />
                            <span className="min-w-0 flex-1">
                                <span
                                    title={coach.fullName}
                                    className="block line-clamp-2 break-words font-medium"
                                >
                                    {coach.fullName}
                                </span>
                                {showTeam ? (
                                    <span
                                        title={coach.team.name}
                                        className="block line-clamp-2 break-words text-sm text-ink-muted"
                                    >
                                        {coach.team.name} ·{" "}
                                        <span dir="ltr">{coach.season.label}</span>
                                    </span>
                                ) : null}
                            </span>
                            <span className="shrink-0 text-sm text-ink-muted">
                                {coachRoleLabels[coach.role]}
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </Card>
    );
}
