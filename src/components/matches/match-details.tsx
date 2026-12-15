import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { getMatchById, getTeamRoster } from "@/lib/data";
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
            ? [{ id: "venue", label: "الملعب", content: <MatchVenue venue={match.venue} /> }]
            : []),
        {
            id: "stats",
            label: "الإحصائيات",
            content: (
                <EmptyState
                    title="الإحصائيات قريباً"
                    description="سيتم عرض إحصائيات المباراة هنا في تحديث قادم."
                />
            ),
        },
    ];

    return (
        <>
            {/* Only while the match is live: it stops by itself when the match ends */}
            {match.status === "live" ? <LiveRefresh /> : null}

            <MatchScoreboard match={match} />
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
                <div className="mt-8 grid grid-cols-3 items-center gap-6">
                    <Skeleton className="mx-auto h-24 w-24 rounded-full" />
                    <Skeleton className="mx-auto h-14 w-40" />
                    <Skeleton className="mx-auto h-24 w-24 rounded-full" />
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
