import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ArrowLeftIcon, TrophyIcon } from "@/components/ui/icons";
import { genderLabels } from "@/lib/labels";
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
            className="relative flex flex-col gap-4 p-5 transition-colors hover:bg-navy-700"
        >
            <Link
                href={routes.competition(competition.slug)}
                className="absolute inset-0 z-10 rounded-card"
            >
                <span className="sr-only">{competition.name}</span>
            </Link>

            <div className="flex items-start gap-4">
                {competition.logoUrl ? (
                    // A plain <img> is used because next/image needs the remote hosts to be configured,
                    // and where logos are hosted is a backend decision. Switch to next/image then.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={competition.logoUrl}
                        alt=""
                        loading="lazy"
                        className="size-14 shrink-0 rounded-full bg-navy-700 object-cover"
                    />
                ) : (
                    <span
                        aria-hidden="true"
                        className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand"
                    >
                        <TrophyIcon className="size-7" />
                    </span>
                )}
                <h3 className="min-w-0 flex-1 text-lg font-bold leading-snug">{competition.name}</h3>
                <ArrowLeftIcon className="size-5 shrink-0 text-ink-muted" />
            </div>

            <div className="flex flex-wrap gap-2">
                <Chip>{competition.ageGroup.label}</Chip>
                <Chip>{genderLabels[competition.gender]}</Chip>
                <Chip>{competition.governorate.name}</Chip>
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
                <span>
                    {teamsCount > 0 ? `عدد الفرق: ${teamsCount}` : "لم يُعلن عن الفرق بعد"}
                </span>
            </div>
        </Card>
    );
}
