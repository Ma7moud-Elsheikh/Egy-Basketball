import { FollowButton } from "@/components/following/follow-button";
import { TeamLogo } from "@/components/ui/team-logo";
import type { ClubView } from "@/types";
import { clubLocationLabel, teamsCountLabel } from "./club-card";

// Top of the club page: logo, name, location, description, and the follow button.
// Anything the data does not have (English name, city, description) is simply hidden.
export function ClubHeader({ club }: { club: ClubView }) {
    const location = clubLocationLabel(club);

    return (
        <header className="glass-strong rounded-panel p-5 sm:p-8">
            <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-start">
                <TeamLogo team={club} className="size-24 sm:size-28" />

                <div className="min-w-0">
                    <h1 className="font-display text-3xl leading-tight sm:text-5xl">{club.name}</h1>
                    {club.nameEn ? (
                        <p dir="auto" className="mt-1 text-ink-muted">
                            {club.nameEn}
                        </p>
                    ) : null}
                    <p className="mt-1 text-ink-muted">{location ?? "المنطقة غير محددة"}</p>
                    {club.description ? (
                        <p className="mt-3 max-w-2xl text-ink-muted">{club.description}</p>
                    ) : null}

                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                        <FollowButton kind="club" id={club.id} name={club.name} slug={club.slug} />
                        <span className="inline-flex min-h-11 items-center rounded-chip bg-white/10 px-3 text-sm">
                            {teamsCountLabel(club.teams.length)}
                            {club.declaredTeamCount !== null &&
                            club.declaredTeamCount !== club.teams.length
                                ? ` · المسجل في المصدر: ${club.declaredTeamCount}`
                                : ""}
                        </span>
                    </div>
                </div>
            </div>
        </header>
    );
}
