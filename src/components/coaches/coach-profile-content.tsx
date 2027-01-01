import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SectionSkeleton } from "@/components/home/section-skeleton";
import { PlayerList } from "@/components/players/player-list";
import { TeamSnapshot } from "@/components/teams/team-snapshot";
import { Card } from "@/components/ui/card";
import { FactList, type Fact } from "@/components/ui/fact-list";
import { WhistleIcon } from "@/components/ui/icons";
import { SectionHeading } from "@/components/ui/section-heading";
import { Skeleton } from "@/components/ui/states";
import { TeamLogo } from "@/components/ui/team-logo";
import { getCoachProfile, getTeamParticipations, getTeamRoster } from "@/lib/data";
import { coachRoleLabels } from "@/lib/labels";
import { routes } from "@/lib/routes";

// Content of the coach page. It reads the route params, so the page wraps it in <Suspense>.
// Coaches have no photos: the badge below is a whistle icon.
export async function CoachProfileContent({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;

    const profile = await getCoachProfile(id);
    if (!profile) notFound();

    // Assignments are sorted with the newest season first
    const [latest] = profile.assignments;

    const [participations, players] = await Promise.all([
        getTeamParticipations(latest.team.id),
        // The roster only holds public players
        getTeamRoster(latest.team.id, latest.season.id),
    ]);

    const participation = participations.find((item) => item.season.id === latest.season.id);

    const facts: Fact[] = [
        { label: "الدور", value: coachRoleLabels[latest.role] },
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
                        className="flex size-24 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-brand"
                    >
                        <WhistleIcon className="size-12" />
                    </span>

                    <div className="min-w-0">
                        <h1 className="font-display text-3xl leading-tight sm:text-5xl">
                            {profile.fullName}
                        </h1>
                        <p className="mt-2 text-ink-soft">
                            {coachRoleLabels[latest.role]} ·{" "}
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

            <section aria-labelledby="coach-facts-title" className="mt-10">
                <SectionHeading id="coach-facts-title" title="بطاقة المدرب" />
                <FactList facts={facts} className="mt-4" />
            </section>

            <div className="mt-12">
                <Suspense fallback={<SectionSkeleton />}>
                    <TeamSnapshot
                        id="coach-team-title"
                        title={`أداء ${latest.team.name}`}
                        teamId={latest.team.id}
                        seasonId={latest.season.id}
                    />
                </Suspense>
            </div>

            {players.length > 0 ? (
                <section aria-labelledby="coach-players-title" className="mt-12">
                    <SectionHeading
                        id="coach-players-title"
                        title="لاعبو الفريق"
                        href={routes.team(latest.team.slug)}
                        linkLabel="صفحة الفريق"
                    />
                    <div className="mt-4">
                        <PlayerList players={players} />
                    </div>
                </section>
            ) : null}

            <section aria-labelledby="coach-teams-title" className="mt-12">
                <SectionHeading id="coach-teams-title" title="الفرق والمواسم" />

                <Card variant="solid" className="mt-4 overflow-hidden">
                    <ul>
                        {profile.assignments.map((assignment) => (
                            <li
                                key={assignment.id}
                                className="border-t border-white/10 first:border-t-0"
                            >
                                <Link
                                    href={routes.team(assignment.team.slug)}
                                    className="flex min-h-16 items-center gap-4 px-5 py-3 transition-colors hover:bg-white/5"
                                >
                                    <TeamLogo team={assignment.team} className="size-10" />
                                    <span className="min-w-0 flex-1">
                                        <span
                                            title={assignment.team.name}
                                            className="block line-clamp-2 break-words font-medium"
                                        >
                                            {assignment.team.name}
                                        </span>
                                        <span className="block text-sm text-ink-muted">
                                            موسم <span dir="ltr">{assignment.season.label}</span>
                                        </span>
                                    </span>
                                    <span className="shrink-0 text-sm text-ink-soft">
                                        {coachRoleLabels[assignment.role]}
                                    </span>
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
export function CoachProfileSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="h-44 w-full rounded-panel" />
            <Skeleton className="mt-10 h-9 w-48" />
            <Skeleton className="mt-4 h-48 w-full rounded-card" />
        </div>
    );
}
