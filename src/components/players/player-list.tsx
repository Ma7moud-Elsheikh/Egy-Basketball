import Link from "next/link";
import { Card } from "@/components/ui/card";
import { positionLabels } from "@/lib/labels";
import { routes } from "@/lib/routes";
import type { PlayerView } from "@/types";

type PlayerListProps = {
    players: readonly PlayerView[];
    /** Show the team and season under each name. Turn it on for lists that mix teams. */
    showTeam?: boolean;
};

// A list of public players. PRIVACY: it only shows a jersey number, a name and a position.
// Players have no photos, so there is no avatar here.
export function PlayerList({ players, showTeam = false }: PlayerListProps) {
    return (
        <Card variant="solid" className="overflow-hidden">
            <ul>
                {players.map((player) => (
                    <li key={player.id} className="border-t border-white/10 first:border-t-0">
                        <Link
                            href={routes.player(player.personId)}
                            className="flex min-h-14 items-center gap-4 px-5 py-3 transition-colors hover:bg-white/5"
                        >
                            <span className="font-score flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg font-bold">
                                {player.jerseyNumber ?? "-"}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span
                                    title={player.fullName}
                                    className="block line-clamp-2 break-words font-medium"
                                >
                                    {player.fullName}
                                </span>
                                {showTeam ? (
                                    <span
                                        title={player.team.name}
                                        className="block line-clamp-2 break-words text-sm text-ink-muted"
                                    >
                                        {player.team.name} ·{" "}
                                        <span dir="ltr">{player.season.label}</span>
                                    </span>
                                ) : null}
                            </span>
                            {player.position ? (
                                <span className="shrink-0 text-sm text-ink-muted">
                                    {positionLabels[player.position]}
                                </span>
                            ) : null}
                        </Link>
                    </li>
                ))}
            </ul>
        </Card>
    );
}
