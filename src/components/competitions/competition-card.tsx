import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { TeamLogo } from "@/components/ui/team-logo";
import { getCompetitionFactLabels } from "@/lib/labels";
import { routes } from "@/lib/routes";
import type { CompetitionDetails } from "@/types";
import { getSeasonTeams } from "./competition-utils";

function Chip({ children }: { children: React.ReactNode }) {
    return (
        <span className="rounded-chip bg-white/10 px-2.5 py-0.5 text-sm text-ink-muted">
            {children}
        </span>
    );
}

// A competition summary. The whole card is ONE link to the competition page.
export function CompetitionCard({ details }: { details: CompetitionDetails }) {
    const { competition, season } = details;
    const teamsCount = getSeasonTeams(details).length;

    return (
        <Card
            as="article"
            variant="solid"
            className="relative flex h-full flex-col gap-4 p-5 transition-colors hover:bg-navy-700"
        >
            <Link
                href={routes.competition(competition.slug)}
                className="absolute inset-0 z-10 rounded-card"
            >
                <span className="sr-only">{competition.name}</span>
            </Link>

            <div className="flex items-start gap-4">
                {/* Real logo, or a branded initials badge when none exists */}
                <TeamLogo team={competition} className="size-14" />
                <h3
                    title={competition.name}
                    className="min-w-0 flex-1 break-words text-lg font-bold leading-snug"
                >
                    {competition.name}
                </h3>
                <ArrowLeftIcon className="size-5 shrink-0 text-ink-muted" />
            </div>

            <div className="flex flex-wrap gap-2">
                {getCompetitionFactLabels(competition).map((label) => (
                    <Chip key={label}>{label}</Chip>
                ))}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-3 text-sm text-ink-muted">
                <span>
                    {season ? (
                        <>
                            موسم <span dir="ltr">{season.label}</span>
                        </>
                    ) : (
                        "لا توجد مواسم بعد"
                    )}
                </span>
                <span>{teamsCount > 0 ? `عدد الفرق: ${teamsCount}` : "لم يُعلن عن الفرق بعد"}</span>
            </div>
        </Card>
    );
}
