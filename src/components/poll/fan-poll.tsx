"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Card } from "@/components/ui/card";
import { TeamLogo } from "@/components/ui/team-logo";
import {
    castPollVote,
    isPollOpen,
    pollPercentages,
    readPollVote,
    type PollSide,
} from "@/lib/poll";
import type { Team } from "@/types";

export type FanPollMatch = {
    id: string;
    status: string;
    startsAt: string;
    startsAtIsDateOnly: boolean;
    competitionName: string;
    dateLabel: string;
    timeLabel: string | null;
    homeTeam: Team;
    awayTeam: Team;
};

function countdownLabel(startsAt: string, now: Date): string {
    const diff = Date.parse(startsAt) - now.getTime();
    if (diff <= 0) return "بدأت المباراة — التصويت مقفول";
    const minutes = Math.floor(diff / 60000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const mins = minutes % 60;
    if (days > 0) return `يتبقى ${days} يوم و${hours} ساعة`;
    if (hours > 0) return `يتبقى ${hours} ساعة و${mins} دقيقة`;
    return `يتبقى ${mins} دقيقة`;
}

/**
 * Fan poll «مين هيكسب؟» on the featured upcoming match.
 *
 * LOCAL DEMO: there is no backend yet (Phase 4), so the vote is stored on
 * this device only — one vote, unchangeable, closing at match start, like
 * the client's own poll. Percentages are a labelled demo seed plus this
 * device's vote, never presented as real collective votes.
 */
export function FanPoll({ match }: { match: FanPollMatch }) {
    const [castVote, setCastVote] = useState<PollSide | null>(null);
    const storedVote = useSyncExternalStore(
        () => () => {},
        () => readPollVote(match.id),
        () => null,
    );
    const ready = useSyncExternalStore(
        () => () => {},
        () => true,
        () => false,
    );
    const myVote = castVote ?? storedVote;
    const [now, setNow] = useState(() => new Date());
    const [counts, setCounts] = useState<{ home: number; away: number } | null>(null);
    const [voteError, setVoteError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        fetch(`/api/poll?matchId=${encodeURIComponent(match.id)}`, {
            headers: { accept: "application/json" },
        })
            .then(async (response) => {
                if (!response.ok) return;
                const payload: unknown = await response.json().catch(() => null);
                const remote =
                    typeof payload === "object" && payload !== null
                        ? (payload as { counts?: { home: number; away: number } | null }).counts
                        : null;
                if (!cancelled && remote) setCounts(remote);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [match.id]);

    useEffect(() => {
        const timer = window.setInterval(() => setNow(new Date()), 30000);
        return () => window.clearInterval(timer);
    }, []);

    const open = isPollOpen(match, now);
    const demo = pollPercentages(match.id, myVote);
    const total = counts ? counts.home + counts.away : 0;
    const percentages =
        counts && total > 0
            ? {
                  home: Math.round((counts.home / total) * 100),
                  away: 100 - Math.round((counts.home / total) * 100),
                  total,
              }
            : counts
              ? { home: 50, away: 50, total: 0 }
              : demo;
    const showPercentages = myVote !== null || !open;

    const vote = (side: PollSide) => {
        if (!open || myVote) return;
        setVoteError(null);
        fetch("/api/poll", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ matchId: match.id, side }),
        })
            .then(async (response) => {
                const payload: unknown = await response.json().catch(() => null);
                if (!response.ok) {
                    const error =
                        typeof payload === "object" &&
                        payload !== null &&
                        typeof (payload as { error?: unknown }).error === "string"
                            ? (payload as { error: string }).error
                            : "تعذّر تسجيل الصوت. حاول مرة أخرى.";
                    setVoteError(error);
                    return;
                }
                const remote =
                    typeof payload === "object" && payload !== null
                        ? (payload as { counts?: { home: number; away: number } }).counts
                        : null;
                if (remote) setCounts(remote);
                setCastVote(castPollVote(match.id, side));
            })
            .catch(() => setVoteError("تعذّر الاتصال بالخادم، فالصوت لم يُسجل."));
    };

    const sides: { side: PollSide; team: Team; percent: number }[] = [
        { side: "home", team: match.homeTeam, percent: percentages.home },
        { side: "away", team: match.awayTeam, percent: percentages.away },
    ];

    return (
        <Card variant="solid" className="p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-2xl">مين هيكسب؟</h2>
                <p className="text-sm text-ink-muted">
                    {match.startsAtIsDateOnly
                        ? match.dateLabel
                        : `${match.dateLabel}${match.timeLabel ? ` · ${match.timeLabel}` : ""} · ${countdownLabel(match.startsAt, now)}`}
                </p>
            </div>
            <p className="mt-1 truncate text-sm text-ink-muted">{match.competitionName}</p>

            <div className="mt-5 grid grid-cols-2 gap-3">
                {sides.map(({ side, team, percent }) => {
                    const mine = myVote === side;
                    return (
                        <button
                            key={side}
                            type="button"
                            disabled={!ready || !open || myVote !== null}
                            aria-pressed={mine}
                            onClick={() => vote(side)}
                            className={`flex min-h-28 flex-col items-center justify-center gap-2 rounded-card border p-4 text-center transition-colors ${
                                mine
                                    ? "border-brand bg-brand/15"
                                    : "border-white/10 bg-white/5 enabled:hover:bg-white/10"
                            } disabled:cursor-default`}
                        >
                            <TeamLogo team={team} className="size-12" />
                            <span className="line-clamp-2 font-bold">{team.name}</span>
                            {showPercentages ? (
                                <span className="font-score text-2xl font-bold text-brand">
                                    {percent}%
                                </span>
                            ) : null}
                            {mine ? (
                                <span className="text-xs font-medium text-brand">صوتك</span>
                            ) : null}
                        </button>
                    );
                })}
            </div>

            {showPercentages ? (
                <div
                    aria-hidden="true"
                    className="mt-4 flex h-2 overflow-hidden rounded-full bg-white/10"
                >
                    <div className="bg-brand" style={{ width: `${percentages.home}%` }} />
                    <div className="bg-navy-700" style={{ width: `${percentages.away}%` }} />
                </div>
            ) : null}

            <p className="mt-4 text-sm text-ink-muted">
                {!open
                    ? "التصويت مقفول — بيقفل لحظة بداية المباراة."
                    : myVote
                      ? "صوتك اتسجل ومش هيتغير."
                      : "صوت واحد لكل زائر، ومش هيتغير بعد ما تصوت."}{" "}
                <span className="text-ink-soft">
                    {counts
                        ? `النسب من أصوات الجمهور الحقيقية (${percentages.total} صوت).`
                        : "النسب بتتحدث مع أصوات الجمهور."}
                </span>
            </p>
            {voteError ? (
                <p role="alert" className="mt-2 text-sm font-bold text-status-live">{voteError}</p>
            ) : null}
        </Card>
    );
}
