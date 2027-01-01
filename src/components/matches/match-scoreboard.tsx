import Link from "next/link";
import { PinIcon } from "@/components/ui/icons";
import { StatusBadge } from "@/components/ui/status-badge";
import { TeamLogo } from "@/components/ui/team-logo";
import { formatFullDate, formatMatchTime } from "@/lib/format";
import { getPeriodLabel } from "@/lib/labels";
import { routes } from "@/lib/routes";
import type { MatchView } from "@/types";

function TeamColumn({ team }: { team: MatchView["homeTeam"] }) {
    return (
        <div className="flex min-w-0 flex-col items-center gap-3 text-center">
            <TeamLogo team={team} className="size-16 sm:size-24" />
            <Link
                href={routes.team(team.slug)}
                className="line-clamp-2 w-full break-words text-base font-bold underline-offset-4 hover:underline sm:text-xl"
            >
                {team.name}
            </Link>
        </div>
    );
}

// The middle of the scoreboard: score, time, or "VS", depending on the match state.
function ScoreCenter({ match }: { match: MatchView }) {
    const { homeScore, awayScore } = match;

    if (homeScore !== null && awayScore !== null) {
        const finished = match.status === "finished";
        // In a finished match the loser is dimmed. A live score keeps both sides bright.
        const homeStrong = !finished || homeScore > awayScore;
        const awayStrong = !finished || awayScore > homeScore;

        return (
            <div className="flex flex-col items-center gap-2">
                {/* Announced politely to screen readers whenever the live score changes */}
                <p className="sr-only" aria-live={match.status === "live" ? "polite" : undefined}>
                    النتيجة {homeScore} مقابل {awayScore}
                    {match.status === "live" ? `، ${getPeriodLabel(match.period)}` : ""}
                </p>
                {/* Home score first: in RTL it sits on the same side as the home team */}
                <div
                    aria-hidden="true"
                    className="font-score flex items-center gap-2 text-5xl font-bold sm:gap-4 sm:text-7xl"
                >
                    <span className={homeStrong ? "text-ink" : "text-ink-muted"}>{homeScore}</span>
                    <span className="text-ink-muted">-</span>
                    <span className={awayStrong ? "text-ink" : "text-ink-muted"}>{awayScore}</span>
                </div>
                {match.status === "live" ? (
                    <p className="font-medium text-status-live">{getPeriodLabel(match.period)}</p>
                ) : null}
            </div>
        );
    }

    if (match.status === "scheduled" && !match.startsAtIsDateOnly) {
        return (
            <p className="font-score text-4xl font-bold sm:text-6xl">
                {formatMatchTime(match.startsAt)}
            </p>
        );
    }

    // Postponed and cancelled matches have no time or score to emphasize.
    return <p className="font-score text-3xl font-bold text-ink-muted sm:text-5xl">VS</p>;
}

export function MatchScoreboard({ match }: { match: MatchView }) {
    return (
        <section aria-labelledby="match-title" className="glass-strong rounded-panel p-5 sm:p-8">
            <h1 id="match-title" className="sr-only">
                {match.homeTeam.name} ضد {match.awayTeam.name}
            </h1>

            <div className="flex min-w-0 items-center justify-between gap-3">
                <p
                    title={`${match.competition.name} · ${match.group.name}`}
                    className="min-w-0 line-clamp-2 break-words text-sm text-ink-soft"
                >
                    <Link
                        href={routes.competition(match.competition.slug)}
                        className="underline-offset-4 hover:text-ink hover:underline"
                    >
                        {match.competition.name}
                    </Link>
                    {" · "}
                    {match.group.name}
                </p>
                <StatusBadge
                    status={match.status}
                    awaitingResult={match.awaitingResult}
                    className="shrink-0"
                />
            </div>

            {/* minmax(0, 1fr) lets the team columns shrink, so long names never push the layout wider than the screen */}
            <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-6">
                <TeamColumn team={match.homeTeam} />
                <ScoreCenter match={match} />
                <TeamColumn team={match.awayTeam} />
            </div>

            {match.statusNote ? (
                <p className="mt-4 text-center text-ink-soft">{match.statusNote}</p>
            ) : null}

            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-white/10 pt-4 text-sm text-ink-soft">
                <span>
                    {formatFullDate(match.startsAt)}
                    {match.startsAtIsDateOnly
                        ? " · الوقت يُعلن لاحقًا"
                        : ` · ${formatMatchTime(match.startsAt)}`}
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <PinIcon className="size-4 shrink-0 text-brand" />
                    {match.venue?.name ?? match.venueName ?? "الملعب يُعلن لاحقًا"}
                </span>
            </div>

            {match.status === "live" ? (
                <p className="mt-3 text-center text-xs text-ink-muted">تتحدّث النتيجة تلقائياً</p>
            ) : null}
        </section>
    );
}
