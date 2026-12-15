import { CoachList } from "@/components/coaches/coach-list";
import { PlayerList } from "@/components/players/player-list";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import type { CoachView, PlayerView } from "@/types";

type TeamPeopleProps = {
    /** PUBLIC players only: the data layer already removes the hidden ones. */
    players: readonly PlayerView[];
    coaches: readonly CoachView[];
};

// The roster and the coaching staff of the team for its current (or newest) season.
export function TeamPeople({ players, coaches }: TeamPeopleProps) {
    const seasonLabel = players[0]?.season.label ?? coaches[0]?.season.label;

    return (
        <div className="grid gap-10 lg:grid-cols-3">
            <section aria-labelledby="team-players-title" className="lg:col-span-2">
                <SectionHeading id="team-players-title" title="اللاعبات" />
                {seasonLabel ? (
                    <p className="mt-1 text-sm text-ink-muted">
                        موسم <span dir="ltr">{seasonLabel}</span>
                    </p>
                ) : null}

                <div className="mt-4">
                    {players.length === 0 ? (
                        <EmptyState title="لم يتم الإعلان عن اللاعبات بعد" />
                    ) : (
                        <PlayerList players={players} />
                    )}
                </div>
            </section>

            <section aria-labelledby="team-coaches-title">
                <SectionHeading id="team-coaches-title" title="الجهاز الفني" />

                <div className="mt-4">
                    {coaches.length === 0 ? (
                        <EmptyState title="لم يتم الإعلان عن الجهاز الفني بعد" />
                    ) : (
                        <CoachList coaches={coaches} />
                    )}
                </div>
            </section>
        </div>
    );
}
