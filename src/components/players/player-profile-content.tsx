import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SectionSkeleton } from "@/components/home/section-skeleton";
import { TeamSnapshot } from "@/components/teams/team-snapshot";
import { Card } from "@/components/ui/card";
import { FactList, type Fact } from "@/components/ui/fact-list";
import { TrophyIcon } from "@/components/ui/icons";
import { SectionHeading } from "@/components/ui/section-heading";
import { Skeleton } from "@/components/ui/states";
import { TeamLogo } from "@/components/ui/team-logo";
import { getPlayerProfile, getTeamParticipations, getTeamRoster } from "@/lib/data";
import { positionLabels } from "@/lib/labels";
import { routes } from "@/lib/routes";
import { PlayerList } from "./player-list";

// Content of the player page. It reads the route params, so the page wraps it in <Suspense>.
//
// PRIVACY: getPlayerProfile returns null for unknown players AND for hidden ones,
// so both end up on the same 404 page and nobody can tell them apart.
// Only public data is shown: name, jersey number, position, and the public team members.
// There is no photo and no avatar: the badge below shows the jersey number only.
export async function PlayerProfileContent({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;

    const profile = await getPlayerProfile(id);
    if (!profile) notFound();

    // Entries are sorted with the newest season first
    const [latest] = profile.entries;

    const [participations, roster] = await Promise.all([
        getTeamParticipations(latest.team.id),
        getTeamRoster(latest.team.id, latest.season.id),
    ]);

    const participation = participations.find((item) => item.season.id === latest.season.id);
    // The roster only holds public players, so hidden teammates never appear here
    const teammates = roster.filter((player) => player.personId !== profile.personId);

    const facts: Fact[] = [
        {
            label: "الفريق",
            value: (
                <Link
                    href={routes.team(latest.team.slug)}
                    className="underline-offset-4 hover:text-brand hover:underline"
                >
                    {latest.team.name}
                </Link>
            ),
        },
        {
            label: "رقم القميص",
            value:
                latest.jerseyNumber !== null ? (
                    <span className="font-score text-lg">{latest.jerseyNumber}</span>
                ) : null,
        },
        { label: "المركز", value: latest.position ? positionLabels[latest.position] : null },
        { label: "الموسم", value: <span dir="ltr">{latest.season.label}</span> },
        {
            label: "البطولة",
            value: participation ? (
                <Link
                    href={routes.competition(participation.competition.slug)}
                    className="underline-offset-4 hover:text-brand hover:underline"
                >
                    {participation.competition.name}
                </Link>
            ) : null,
        },
        { label: "المجموعة", value: participation?.group.name ?? null },
    ];

    return (
        <>
            <header className="glass-strong rounded-panel p-5 sm:p-8">
                <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-start">
                    <span
                        aria-hidden="true"
                        className="font-score flex size-24 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-5xl font-bold"
                    >
                        {latest.jerseyNumber ?? "-"}
                    </span>

                    <div className="min-w-0">
                        <h1 className="font-display text-3xl leading-tight sm:text-5xl">
                            {profile.fullName}
                        </h1>
                        <p className="mt-2 text-ink-soft">
                            {latest.position ? `${positionLabels[latest.position]} · ` : ""}
                            <Link
                                href={routes.team(latest.team.slug)}
                                className="underline-offset-4 hover:text-brand hover:underline"
                            >
                                {latest.team.name}
                            </Link>
                        </p>
                    </div>
                </div>
            </header>

            <div className="mt-10 grid gap-8 lg:grid-cols-2">
                <section aria-labelledby="player-facts-title">
                    <SectionHeading id="player-facts-title" title="بطاقة اللاعب" />
                    <FactList facts={facts} className="mt-4" />
                </section>

                <section aria-labelledby="player-stats-title">
                    <SectionHeading id="player-stats-title" title="الإحصائيات" />
                    <Card variant="solid" className="mt-4 flex flex-col gap-3 p-5">
                        <span
                            aria-hidden="true"
                            className="flex size-11 items-center justify-center rounded-full bg-amber/15 text-amber"
                        >
                            <TrophyIcon className="size-6" />
                        </span>
                        <p className="font-bold">الإحصائيات الفردية قريباً</p>
                        <p className="text-sm leading-7 text-ink-soft">
                            ستظهر هنا إحصائيات اللاعب (المشاركات والنقاط) في تحديث قادم. أما أداء
                            الفريق فتجده بالأسفل.
                        </p>
                    </Card>
                </section>
            </div>

            <div className="mt-12">
                <Suspense fallback={<SectionSkeleton />}>
                    <TeamSnapshot
                        id="player-team-title"
                        title={`أداء ${latest.team.name}`}
                        teamId={latest.team.id}
                        seasonId={latest.season.id}
                    />
                </Suspense>
            </div>

            {teammates.length > 0 ? (
                <section aria-labelledby="player-teammates-title" className="mt-12">
                    <SectionHeading
                        id="player-teammates-title"
                        title="زملاء الفريق"
                        href={routes.team(latest.team.slug)}
                        linkLabel="صفحة الفريق"
                    />
                    <div className="mt-4">
                        <PlayerList players={teammates} />
                    </div>
                </section>
            ) : null}

            <section aria-labelledby="player-teams-title" className="mt-12">
                <SectionHeading id="player-teams-title" title="الفرق والمواسم" />

                <Card variant="solid" className="mt-4 overflow-hidden">
                    <ul>
                        {profile.entries.map((entry) => (
                            <li
                                key={entry.id}
                                className="border-t border-white/10 first:border-t-0"
                            >
                                <Link
                                    href={routes.team(entry.team.slug)}
                                    className="flex min-h-16 items-center gap-4 px-5 py-3 transition-colors hover:bg-white/5"
                                >
                                    <TeamLogo team={entry.team} className="size-10" />
                                    <span className="min-w-0 flex-1">
                                        <span
                                            title={entry.team.name}
                                            className="block line-clamp-2 break-words font-medium"
                                        >
                                            {entry.team.name}
                                        </span>
                                        <span className="block text-sm text-ink-muted">
                                            موسم <span dir="ltr">{entry.season.label}</span>
                                            {entry.jerseyNumber !== null
                                                ? ` · رقم القميص ${entry.jerseyNumber}`
                                                : ""}
                                        </span>
                                    </span>
                                    {entry.position ? (
                                        <span className="shrink-0 text-sm text-ink-soft">
                                            {positionLabels[entry.position]}
                                        </span>
                                    ) : null}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </Card>
            </section>
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function PlayerProfileSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="h-44 w-full rounded-panel" />
            <div className="mt-10 grid gap-8 lg:grid-cols-2">
                <Skeleton className="h-64 w-full rounded-card" />
                <Skeleton className="h-64 w-full rounded-card" />
            </div>
        </div>
    );
}
