import Link from "next/link";
import { PinIcon } from "@/components/ui/icons";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { TeamLogo } from "@/components/ui/team-logo";
import { formatDayMonth, formatMatchTime } from "@/lib/format";
import { getPeriodLabel } from "@/lib/labels";
import { routes } from "@/lib/routes";
import type { MatchView } from "@/types";

type MatchCardProps = {
    match: MatchView;
    /** Show the date under the time of a scheduled match. Turn it off in "today" lists. */
    showDate?: boolean;
    /** Show the competition name before the group name in the header. */
    showCompetition?: boolean;
    className?: string;
};

function TeamBlock({ team }: { team: MatchView["homeTeam"] }) {
    return (
        <div className="flex min-w-0 flex-col items-center gap-2 text-center">
            <TeamLogo team={team} className="size-12 sm:size-14" />
            <p
                title={team.name}
                className="line-clamp-2 w-full break-words text-sm font-medium sm:text-base"
            >
                {/* The short name saves space on small screens */}
                <span className="sm:hidden">{team.shortName ?? team.name}</span>
                <span className="hidden sm:inline">{team.name}</span>
            </p>
        </div>
    );
}

// The middle of the card: time, score, or "VS", depending on the match state.
function CenterBlock({ match, showDate }: { match: MatchView; showDate: boolean }) {
    const { homeScore, awayScore } = match;

    // Live and finished matches have a score.
    if (homeScore !== null && awayScore !== null) {
        const finished = match.status === "finished";
        // In a finished match the loser is dimmed. A live score keeps both sides bright.
        const homeStrong = !finished || homeScore > awayScore;
        const awayStrong = !finished || awayScore > homeScore;

        return (
            <div className="flex flex-col items-center gap-1">
                <p className="sr-only">
                    النتيجة {homeScore} مقابل {awayScore}
                </p>
                {/* Home score first: in RTL it sits on the same side as the home team */}
                <div
                    aria-hidden="true"
                    className="font-score flex items-center gap-1.5 text-3xl font-bold sm:gap-2 sm:text-4xl"
                >
                    <span className={homeStrong ? "text-ink" : "text-ink-muted"}>{homeScore}</span>
                    <span className="text-ink-muted">-</span>
                    <span className={awayStrong ? "text-ink" : "text-ink-muted"}>{awayScore}</span>
                </div>
                {match.status === "live" ? (
                    <p className="text-sm font-medium text-status-live">
                        {getPeriodLabel(match.period)}
                    </p>
                ) : null}
            </div>
        );
    }

    if (match.status === "scheduled") {
        // Date-only matches have no published kick-off time: never show the
        // placeholder midnight as if it were a real time.
        if (match.startsAtIsDateOnly) {
            return (
                <div className="flex flex-col items-center gap-1">
                    <p className="font-score text-xl font-bold text-ink-muted sm:text-2xl">VS</p>
                    {showDate ? (
                        <p className="text-sm text-ink-muted">{formatDayMonth(match.startsAt)}</p>
                    ) : (
                        <p className="text-sm text-ink-muted">الوقت يُعلن لاحقًا</p>
                    )}
                </div>
            );
        }
        return (
            <div className="flex flex-col items-center gap-1">
                <p className="font-score text-2xl font-bold sm:text-3xl">
                    {formatMatchTime(match.startsAt)}
                </p>
                {showDate ? (
                    <p className="text-sm text-ink-muted">{formatDayMonth(match.startsAt)}</p>
                ) : null}
            </div>
        );
    }

    // Postponed and cancelled matches have no time or score to emphasize.
    return <p className="font-score text-xl font-bold text-ink-muted">VS</p>;
}

// A match summary. The whole card is ONE link to the match page:
// the link is stretched over the card, and the card holds no other interactive element.
export function MatchCard({
    match,
    showDate = true,
    showCompetition = true,
    className = "",
}: MatchCardProps) {
    const isLive = match.status === "live";
    const heading = showCompetition
        ? `${match.competition.name} · ${match.group.name}`
        : match.group.name;

    return (
        <Card
            as="article"
            className={`relative flex h-full min-w-0 flex-col gap-4 p-4 transition-colors hover:bg-white/10 sm:p-5 ${
                isLive ? "ring-1 ring-status-live/40" : ""
            } ${className}`}
        >
            <Link href={routes.match(match.id)} className="absolute inset-0 z-10 rounded-card">
                <span className="sr-only">
                    {match.homeTeam.name} ضد {match.awayTeam.name}
                </span>
            </Link>

            <div className="flex min-w-0 items-center justify-between gap-3">
                <p
                    title={heading}
                    className="min-w-0 line-clamp-2 break-words text-sm leading-6 text-ink-soft"
                >
                    {heading}
                </p>
                <StatusBadge
                    status={match.status}
                    awaitingResult={match.awaitingResult}
                    className="shrink-0"
                />
            </div>

            {/* minmax(0, 1fr) lets the team columns shrink, so long names never push the card wider than the screen */}
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
                <TeamBlock team={match.homeTeam} />
                <CenterBlock match={match} showDate={showDate} />
                <TeamBlock team={match.awayTeam} />
            </div>

            {match.statusNote ? (
                <p className="text-center text-sm text-ink-soft">{match.statusNote}</p>
            ) : null}

            <div className="flex min-w-0 items-center gap-1.5 border-t border-white/10 pt-3 text-sm text-ink-soft">
                <PinIcon className="size-4 shrink-0 text-brand" />
                <span
                    title={match.venue?.name ?? match.venueName ?? undefined}
                    className="line-clamp-2 break-words"
                >
                    {match.venue?.name ?? match.venueName ?? "الملعب يُعلن لاحقًا"}
                </span>
            </div>
        </Card>
    );
}
