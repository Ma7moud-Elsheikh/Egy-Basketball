import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { positionLabels } from "@/lib/labels";
import type { PlayerView, Team } from "@/types";

export type TeamRoster = {
    team: Team;
    /** Public players only. The data layer already removes the hidden ones. */
    players: PlayerView[];
};

function RosterCard({ roster }: { roster: TeamRoster }) {
    return (
        <Card variant="solid" className="overflow-hidden">
            <h3 className="border-b border-white/10 bg-white/5 px-5 py-3 font-bold">
                {roster.team.name}
            </h3>

            {roster.players.length === 0 ? (
                <p className="px-5 py-6 text-ink-muted">لم يتم الإعلان عن اللاعبين بعد.</p>
            ) : (
                <ul>
                    {roster.players.map((player) => (
                        <li
                            key={player.id}
                            className="flex items-center gap-4 border-t border-white/10 px-5 py-3 first:border-t-0"
                        >
                            <span className="font-score flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg font-bold">
                                {player.jerseyNumber ?? "-"}
                            </span>
                            <span
                                title={player.fullName}
                                className="min-w-0 flex-1 line-clamp-2 break-words font-medium"
                            >
                                {player.fullName}
                            </span>
                            {player.position ? (
                                <span className="shrink-0 text-sm text-ink-muted">
                                    {positionLabels[player.position]}
                                </span>
                            ) : null}
                        </li>
                    ))}
                </ul>
            )}
        </Card>
    );
}

// "Players" tab: the public roster of both teams for the season of the match.
export function MatchLineups({ home, away }: { home: TeamRoster; away: TeamRoster }) {
    if (home.players.length === 0 && away.players.length === 0) {
        return (
            <EmptyState
                title="لم يتم الإعلان عن اللاعبين بعد"
                description="ستظهر أسماء اللاعبين هنا فور الإعلان عنها."
            />
        );
    }

    return (
        <div className="grid gap-4 md:grid-cols-2">
            <RosterCard roster={home} />
            <RosterCard roster={away} />
        </div>
    );
}
