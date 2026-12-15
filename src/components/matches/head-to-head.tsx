import { MatchCard } from "@/components/matches/match-card";
import { EmptyState } from "@/components/ui/states";
import { getHeadToHead } from "@/lib/data";
import type { MatchView } from "@/types";

/**
 * Head-to-head between the two teams of a match, from counted results in
 * the dataset only. Shows an honest empty state when they never met in the
 * recorded data.
 */
export async function HeadToHeadSection({ match }: { match: MatchView }) {
    const h2h = await getHeadToHead(match.homeTeamId, match.awayTeamId, 5);

    if (h2h.played === 0) {
        return (
            <EmptyState
                title="لا توجد مواجهات سابقة مسجلة"
                description="الفريقان لم يتقابلا في النتائج المسجلة عندنا بعد."
            />
        );
    }

    const rows = [
        { label: "مواجهات مسجلة", home: h2h.played, away: h2h.played },
        { label: "مرات الفوز", home: h2h.teamAWins, away: h2h.teamBWins },
        { label: "نقاط مسجلة", home: h2h.teamAPoints, away: h2h.teamBPoints },
    ];

    return (
        <div>
            <div className="overflow-x-auto">
                <table className="w-full min-w-[20rem] border-collapse text-start">
                    <caption className="sr-only">
                        المواجهات المباشرة بين {match.homeTeam.name} و{match.awayTeam.name}
                    </caption>
                    <thead className="bg-white/5 text-sm text-ink-muted">
                        <tr>
                            <th scope="col" className="px-3 py-3 text-start font-medium">
                                {match.homeTeam.name}
                            </th>
                            <th scope="col" className="px-3 py-3 text-center font-medium">
                                المقارنة
                            </th>
                            <th scope="col" className="px-3 py-3 text-end font-medium">
                                {match.awayTeam.name}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.label} className="border-t border-white/10">
                                <td className="font-score px-3 py-3 text-lg font-bold tabular-nums">
                                    {row.home}
                                </td>
                                <td className="px-3 py-3 text-center text-ink-muted">
                                    {row.label}
                                </td>
                                <td className="font-score px-3 py-3 text-end text-lg font-bold tabular-nums">
                                    {row.away}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <h3 className="mt-6 font-bold">آخر المواجهات</h3>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
                {h2h.meetings.map((meeting) => (
                    <MatchCard key={meeting.id} match={meeting} />
                ))}
            </div>
        </div>
    );
}
