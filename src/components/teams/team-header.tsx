import Link from "next/link";
import { FollowButton } from "@/components/following/follow-button";
import { TeamLogo } from "@/components/ui/team-logo";
import { routes } from "@/lib/routes";
import type { TeamParticipationView, TeamView } from "@/types";

type TeamHeaderProps = {
    team: TeamView;
    participations: readonly TeamParticipationView[];
};

// Top of the team page: logo, name, club, and the competitions the team plays in.
export function TeamHeader({ team, participations }: TeamHeaderProps) {
    return (
        <header className="glass-strong rounded-panel p-5 sm:p-8">
            <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-start">
                <TeamLogo team={team} className="size-24 sm:size-28" />

                <div className="min-w-0">
                    <h1 className="font-display text-3xl leading-tight sm:text-5xl">{team.name}</h1>
                    {team.club ? (
                        <p className="mt-1 text-ink-muted">
                            <Link
                                href={routes.club(team.club.slug)}
                                className="underline-offset-4 hover:text-brand hover:underline"
                            >
                                {team.club.name}
                            </Link>
                        </p>
                    ) : null}
                    <div className="mt-4 flex justify-center sm:justify-start">
                        <FollowButton
                            kind="team"
                            id={team.id}
                            name={team.name}
                            slug={team.slug}
                        />
                    </div>

                    {participations.length > 0 ? (
                        <ul className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
                            {participations.map((item) => (
                                <li key={item.id}>
                                    <Link
                                        href={routes.competition(item.competition.slug)}
                                        className="inline-flex min-h-11 items-center rounded-chip bg-white/10 px-3 py-2 text-start text-sm transition-colors hover:bg-white/15"
                                    >
                                        {item.competition.name} ·{" "}
                                        <span dir="ltr" className="mx-1">
                                            {item.season.label}
                                        </span>
                                        · {item.group.name}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    ) : null}
                </div>
            </div>
        </header>
    );
}
