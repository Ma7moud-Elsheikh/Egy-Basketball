import Link from "next/link";
import { TeamLogo } from "@/components/ui/team-logo";
import { routes } from "@/lib/routes";
import { normalizeSearchText } from "@/lib/text";
import type { Club, Team } from "@/types";

type TeamCardProps = {
    /**
     * The club and the competition context are optional: when known, they
     * are shown under the team name so same-named squads (one per
     * competition/category) are never identical unexplained cards.
     */
    team: Team & { club?: Club | null; contextLabel?: string | null };
    className?: string;
};

// A team entry that links to the team page.
export function TeamCard({ team, className = "" }: TeamCardProps) {
    return (
        <Link
            href={routes.team(team.slug)}
            className={`surface-solid rounded-card flex h-full min-h-16 items-center gap-4 p-4 transition-colors hover:bg-navy-700 ${className}`}
        >
            <TeamLogo team={team} className="size-12" />
            <span className="min-w-0">
                <span title={team.name} className="block break-words font-bold leading-snug">
                    {team.name}
                </span>
                {team.contextLabel || team.club || team.squadLabel ? (
                    <span className="block break-words text-sm leading-snug text-ink-muted">
                        {[
                            team.contextLabel,
                            team.club &&
                            normalizeSearchText(team.club.name) !== normalizeSearchText(team.name)
                                ? team.club.name
                                : null,
                            team.squadLabel ? `فريق ${team.squadLabel}` : null,
                        ]
                            .filter(Boolean)
                            .join(" · ")}
                    </span>
                ) : null}
            </span>
        </Link>
    );
}
