import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { CardSkeleton, Skeleton } from "@/components/ui/states";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { FanPoll } from "@/components/poll/fan-poll";
import { ShareButton } from "@/components/share/share-button";
import { getMatchById, getTeamRoster } from "@/lib/data";
import { formatFullDate, formatMatchTime } from "@/lib/format";
import { HeadToHeadSection } from "./head-to-head";
import { LiveRefresh } from "./live-refresh";
import { MatchInfo } from "./match-info";
import { MatchLineups } from "./match-lineups";
import { MatchScoreboard } from "./match-scoreboard";
import { MatchVenue } from "./match-venue";

// Content of the match page. It reads the route params and data, so the page wraps it in <Suspense>.
export async function MatchDetails({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;

    const match = await getMatchById(id);
    if (!match) notFound();

    const [homePlayers, awayPlayers] = await Promise.all([
        getTeamRoster(match.homeTeamId, match.season.id),
        getTeamRoster(match.awayTeamId, match.season.id),
    ]);

    const hasPlayers = homePlayers.length > 0 || awayPlayers.length > 0;
    const tabs: TabItem[] = [
        { id: "summary", label: "ملخص", content: <MatchInfo match={match} /> },
        // No player data in the imported dataset: the tab hides instead of
        // showing an empty roster for every match.
        ...(hasPlayers
            ? [
                  {
                      id: "players",
                      label: "اللاعبون",
                      content: (
                          <MatchLineups
                              home={{ team: match.homeTeam, players: homePlayers }}
                              away={{ team: match.awayTeam, players: awayPlayers }}
                          />
                      ),
                  },
              ]
            : []),
        ...(match.venue
            ? [{ id: "venue", label: "الملعب", content: <MatchVenue venue={match.venue} venueName={match.venueName} /> }]
            : []),
        {
            id: "h2h",
            label: "المواجهات المباشرة",
            content: (
                <Suspense fallback={<CardSkeleton lines={4} />}>
                    <HeadToHeadSection match={match} />
                </Suspense>
            ),
        },
    ];

    return (
        <>
            {/* Only while the match is live: it stops by itself when the match ends */}
            {match.status === "live" ? <LiveRefresh /> : null}

            <MatchScoreboard match={match} />

            {match.homeScore !== null && match.awayScore !== null ? (
                <div className="mt-4 flex justify-center">
                    <ShareButton
                        payload={{
                            kind: "result",
                            competition: match.competition.name,
                            homeName: match.homeTeam.name,
                            awayName: match.awayTeam.name,
                            homeScore: match.homeScore,
                            awayScore: match.awayScore,
                            dateLabel: formatFullDate(match.startsAt),
                        }}
                        shareText={`${match.homeTeam.name} ${match.homeScore} - ${match.awayScore} ${match.awayTeam.name} | ${match.competition.name} — Egy Basketball`}
                    />
                </div>
            ) : match.status === "scheduled" ? (
                <div className="mt-4 flex justify-center">
                    <ShareButton
                        payload={{
                            kind: "upcoming",
                            competition: match.competition.name,
                            homeName: match.homeTeam.name,
                            awayName: match.awayTeam.name,
                            dateLabel: formatFullDate(match.startsAt),
                            timeLabel: match.startsAtIsDateOnly
                                ? undefined
                                : formatMatchTime(match.startsAt),
                        }}
                        shareText={`${match.homeTeam.name} ضد ${match.awayTeam.name} | ${match.competition.name} — Egy Basketball`}
                    />
                </div>
            ) : null}

            {/* «مين هيكسب؟» on this match itself (retry4/6258: the poll
                only existed on the home page, bound to the featured
                match). Same FanPoll mechanism and /api/poll votes, keyed
                by this match's id; only while it is still upcoming —
                FanPoll itself closes voting at kick-off. */}
            {match.status === "scheduled" && !match.awaitingResult ? (
                <section aria-label="تصويت الجمهور" className="mt-8">
                    <FanPoll
                        match={{
                            id: match.id,
                            status: match.status,
                            startsAt: match.startsAt,
                            startsAtIsDateOnly: match.startsAtIsDateOnly,
                            competitionName: match.competition.name,
                            dateLabel: formatFullDate(match.startsAt),
                            timeLabel: match.startsAtIsDateOnly
                                ? null
                                : formatMatchTime(match.startsAt),
                            homeTeam: match.homeTeam,
                            awayTeam: match.awayTeam,
                        }}
                    />
                </section>
            ) : null}

            <Tabs className="mt-8" label="تفاصيل المباراة" tabs={tabs} />
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function MatchDetailsSkeleton() {
    return (
        <div aria-hidden="true">
            <Card className="p-8">
                <Skeleton className="h-5 w-1/3" />
                <div className="mt-8 grid grid-cols-3 items-center gap-3 sm:gap-6">
                    <Skeleton className="mx-auto h-16 w-16 rounded-full sm:h-24 sm:w-24" />
                    <Skeleton className="mx-auto h-10 w-20 sm:h-14 sm:w-40" />
                    <Skeleton className="mx-auto h-16 w-16 rounded-full sm:h-24 sm:w-24" />
                </div>
            </Card>
            <div className="mt-8 flex gap-2">
                <Skeleton className="h-11 w-24" />
                <Skeleton className="h-11 w-24" />
                <Skeleton className="h-11 w-24" />
            </div>
            <div className="mt-4">
                <CardSkeleton lines={4} />
            </div>
        </div>
    );
}
