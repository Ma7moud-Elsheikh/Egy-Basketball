import Link from "next/link";
import { Stagger } from "@/components/motion/stagger";
import { ArrowLeftIcon, TrophyIcon } from "@/components/ui/icons";
import { SectionHeading } from "@/components/ui/section-heading";
import { TeamLogo } from "@/components/ui/team-logo";
import { EmptyState } from "@/components/ui/states";
import { getAgeGroupLabel } from "@/lib/labels";
import { routes } from "@/lib/routes";
import { getCompetitionOverviews } from "./competition-overviews";

// List of competitions with their selected season.
export async function CompetitionsSection() {
    const overviews = await getCompetitionOverviews();

    return (
        <section aria-labelledby="competitions-title">
            <SectionHeading id="competitions-title" title="البطولات" href={routes.competitions} />

            {overviews.length === 0 ? (
                <EmptyState className="mt-4" title="لا توجد بطولات حالياً" />
            ) : (
                <Stagger as="ul" className="mt-4 flex flex-col gap-3">
                    {overviews.map(({ competition, season }) => (
                        <li key={competition.id}>
                            <Link
                                href={routes.competition(competition.slug)}
                                className="surface-solid rounded-card flex min-h-16 items-center gap-4 p-4 transition-colors hover:bg-navy-700"
                            >
                                {competition.logoUrl ? (
                                    <TeamLogo team={competition} className="size-12" />
                                ) : (
                                    <span
                                        aria-hidden="true"
                                        className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand"
                                    >
                                        <TrophyIcon className="size-6" />
                                    </span>
                                )}
                                <span className="min-w-0 flex-1">
                                    <span className="block font-bold">{competition.name}</span>
                                    <span className="block text-sm text-ink-muted">
                                        {getAgeGroupLabel(competition.ageGroup)}
                                        {season ? (
                                            <>
                                                {" · موسم "}
                                                <span dir="ltr">{season.label}</span>
                                            </>
                                        ) : null}
                                    </span>
                                </span>
                                <ArrowLeftIcon className="size-5 shrink-0 text-ink-muted" />
                            </Link>
                        </li>
                    ))}
                </Stagger>
            )}
        </section>
    );
}
