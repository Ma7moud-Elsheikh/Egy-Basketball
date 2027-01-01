import Link from "next/link";
import { MatchCard } from "@/components/matches/match-card";
import { SectionHeading } from "@/components/ui/section-heading";
import { StatGrid, type Stat } from "@/components/ui/stat-grid";
import { getMatches, getStandings, getTeamParticipations, upcomingMatchFilters } from "@/lib/data";
import { routes } from "@/lib/routes";
import { getCairoDateKey, getNow } from "@/lib/time";
import type { ID, MatchView, TeamParticipationView } from "@/types";

type TeamSnapshotProps = {
    teamId: ID;
    /** Heading id, referenced by the section's aria-labelledby. */
    id: string;
    title: string;
    /** Season to describe. Defaults to the team's current (or newest) season. */
    seasonId?: ID;
};

/**
 * The competition entry to describe. Participations arrive de-duplicated
 * (one per competition+season) and ranked most-important first from the data
 * layer, so the first usable entry is the team's main competition — never
 * an alphabetically-first youth competition. Knockout-only entries have no
 * table, so they are skipped.
 */
function pickParticipation(
    items: readonly TeamParticipationView[],
    seasonId?: ID,
): TeamParticipationView | null {
    const usable = items.filter((item) => item.stage.type !== "knockout");

    return (
        (seasonId ? usable.find((item) => item.season.id === seasonId) : undefined) ??
        usable.find((item) => item.season.isCurrent) ??
        usable[0] ??
        null
    );
}

const formatDiff = (value: number): string => (value > 0 ? `+${value}` : String(value));

const average = (total: number, games: number): string =>
    games === 0 ? "-" : (total / games).toFixed(1);

function getOutcome(match: MatchView, teamId: ID): "win" | "loss" | null {
    if (match.homeScore === null || match.awayScore === null) return null;

    const isHome = match.homeTeamId === teamId;
    const own = isHome ? match.homeScore : match.awayScore;
    const other = isHome ? match.awayScore : match.homeScore;

    // Basketball has no ties
    return own > other ? "win" : "loss";
}

const getOpponentName = (match: MatchView, teamId: ID): string =>
    match.homeTeamId === teamId ? match.awayTeam.name : match.homeTeam.name;

// A summary of a team's season: standings numbers, the next match and the latest results.
// Everything is calculated from the matches, so it updates when a result changes.
// It renders nothing when the team has no competition entry with a table.
export async function TeamSnapshot({ teamId, id, title, seasonId }: TeamSnapshotProps) {
    const participations = await getTeamParticipations(teamId);
    const participation = pickParticipation(participations, seasonId);
    if (!participation) return null;

    const today = getCairoDateKey(await getNow());

    const [standings, recentPage, upcomingPage] = await Promise.all([
        getStandings(participation.group.id),
        getMatches(
            {
                teamId,
                seasonId: participation.season.id,
                status: ["finished", "forfeit", "awarded"],
                order: "desc",
            },
            { limit: 5 },
        ),
        // Canonical upcoming definition; the "next match" slot then
        // picks the first actually-playable one (not postponed/cancelled).
        getMatches(upcomingMatchFilters(today, { teamId, seasonId: participation.season.id }), {
            limit: 6,
        }),
    ]);

    const row = standings.find((item) => item.teamId === teamId);
    const recent = recentPage.items;
    const next = upcomingPage.items.find(
        (match) => match.status === "live" || match.status === "scheduled",
    );

    const stats: Stat[] = row
        ? [
              {
                  label: "المركز",
                  // No matches played yet: there is no rank to show, and
                  // the computed row would otherwise read as «الأول».
                  value: row.played === 0 ? "—" : row.rank,
                  hint: participation.group.name,
              },
              { label: "لعب", value: row.played },
              { label: "فاز", value: row.won },
              { label: "خسر", value: row.lost },
              {
                  label: "نقاط الدوري",
                  value: row.leaguePoints,
                  // A forfeit earns forfeitPoints (0), not the ordinary loss
                  // point — say so, or the total looks like an arithmetic error.
                  hint:
                      row.forfeits > 0
                          ? `منها ${row.forfeits} انسحاب ` +
                            `بـ${participation.stage.scoringRules.forfeitPoints} نقطة`
                          : undefined,
              },
              {
                  label: "فارق النقاط",
                  // Forced left to right so the plus or minus sign stays in front of the number
                  value: <span dir="ltr">{formatDiff(row.scoreDiff)}</span>,
              },
              { label: "متوسط التسجيل", value: average(row.scored, row.played) },
              { label: "متوسط الاستقبال", value: average(row.conceded, row.played) },
          ]
        : [];

    return (
        <section aria-labelledby={id}>
            <SectionHeading id={id} title={title} />
            <p className="mt-1 text-sm text-ink-soft">
                <Link
                    href={routes.competition(participation.competition.slug)}
                    className="underline-offset-4 hover:text-brand hover:underline"
                >
                    {participation.competition.name}
                </Link>
                {" · "}
                {participation.group.name}
                {" · "}
                <span dir="ltr">{participation.season.label}</span>
            </p>

            <div className="mt-4 flex flex-col gap-6">
                {stats.length > 0 ? <StatGrid stats={stats} /> : null}

                {next || recent.length > 0 ? (
                    <div className="grid gap-6 lg:grid-cols-2">
                        {next ? (
                            <div className="min-w-0">
                                <h3 className="mb-3 font-bold">
                                    {next.status === "live" ? "مباشر الآن" : "المباراة القادمة"}
                                </h3>
                                <MatchCard match={next} showCompetition={false} />
                            </div>
                        ) : null}

                        {recent.length > 0 ? (
                            <div className="min-w-0">
                                <h3 className="mb-3 font-bold">آخر النتائج</h3>
                                <ul
                                    className="flex flex-wrap gap-2"
                                    aria-label="نتائج آخر المباريات"
                                >
                                    {recent.map((match) => {
                                        const outcome = getOutcome(match, teamId);
                                        if (!outcome) return null;

                                        return (
                                            <li
                                                key={match.id}
                                                className={`flex size-10 items-center justify-center rounded-full font-bold ${
                                                    outcome === "win"
                                                        ? "bg-status-scheduled-surface text-status-scheduled"
                                                        : "bg-status-live-surface text-status-live"
                                                }`}
                                            >
                                                <span aria-hidden="true">
                                                    {outcome === "win" ? "ف" : "خ"}
                                                </span>
                                                <span className="sr-only">
                                                    {outcome === "win" ? "فوز" : "خسارة"} ضد{" "}
                                                    {getOpponentName(match, teamId)}
                                                </span>
                                            </li>
                                        );
                                    })}
                                </ul>
                                <div className="mt-4">
                                    <MatchCard match={recent[0]} showCompetition={false} />
                                </div>
                            </div>
                        ) : null}
                    </div>
                ) : null}
            </div>
        </section>
    );
}
