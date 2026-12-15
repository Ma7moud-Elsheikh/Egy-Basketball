import Link from "next/link";
import { TeamLogo } from "@/components/ui/team-logo";
import { routes } from "@/lib/routes";
import type { Club, Team } from "@/types";

type TeamCardProps = {
    /** The club is optional: when it is known, its name is shown under the team name. */
    team: Team & { club?: Club | null };
    className?: string;
};

// A team entry that links to the team page.
export function TeamCard({ team, className = "" }: TeamCardProps) {
    return (
        <Link
            href={routes.team(team.slug)}
            className={`surface-solid rounded-card flex min-h-16 items-center gap-4 p-4 transition-colors hover:bg-navy-700 ${className}`}
        >
            <TeamLogo team={team} className="size-12" />
            <span className="min-w-0">
                <span className="block truncate font-bold">{team.name}</span>
                {team.club || team.squadLabel ? (
                    <span className="block truncate text-sm text-ink-muted">
                        {[team.club?.name, team.squadLabel ? `فريق ${team.squadLabel}` : null]
                            .filter(Boolean)
                            .join(" · ")}
                    </span>
                ) : null}
            </span>
        </Link>
    );
}   
