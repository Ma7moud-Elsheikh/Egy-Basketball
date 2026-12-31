import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ClubCard } from "@/components/clubs/club-card";
import { SectionSkeleton } from "@/components/home/section-skeleton";
import { SectionHeading } from "@/components/ui/section-heading";
import { artworkForSeed } from "@/components/ui/entity-artwork";
import { PageBanner } from "@/components/ui/page-banner";
import { TeamLogo } from "@/components/ui/team-logo";
import { EmptyState } from "@/components/ui/states";
import { getClubs, getGovernorates, getZones } from "@/lib/data";
import { getCompetitionFactLabels } from "@/lib/labels";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
    title: "إسكندرية",
    description: "بطولات وأندية كرة السلة في الإسكندرية: الناشئين والرجال والسيدات.",
    path: routes.alexandria,
});

// Alexandria (إسكندرية): the client's site has a dedicated Alexandria
// section. Everything here is derived from data already imported — the
// Alexandria zone competitions and the clubs recorded in the governorate.
// No official, venue or contact is invented.
async function AlexandriaContent() {
    const [zones, governorates] = await Promise.all([getZones(), getGovernorates()]);
    const zone = zones.find((item) => item.governorate.name === "الإسكندرية");
    const governorate = governorates.find((item) => item.name === "الإسكندرية");
    const clubsPage = governorate
        ? await getClubs({ governorateId: governorate.id }, { limit: 100 })
        : null;
    const clubs = clubsPage?.items ?? [];
    const clubsTotal = zone?.clubsCount ?? clubs.length;

    if (!zone && clubs.length === 0) {
        return (
            <EmptyState
                className="mt-10"
                title="لا توجد بيانات إسكندرية لعرضها حالياً"
                description="ستظهر هنا بطولات وأندية الإسكندرية فور توفر بياناتها."
            />
        );
    }

    return (
        <div className="mt-8 flex flex-col gap-12">
            {zone && zone.competitions.length > 0 ? (
                <section aria-labelledby="alex-competitions">
                    <SectionHeading id="alex-competitions" title="بطولات الإسكندرية" />
                    <ul className="mt-4 grid gap-3 md:grid-cols-2">
                        {zone.competitions.map((competition) => (
                            <li key={competition.id}>
                                <Link
                                    href={routes.competition(competition.slug)}
                                    className="surface-solid rounded-card flex min-h-16 items-center gap-4 p-4 transition-colors hover:bg-navy-700"
                                >
                                    <TeamLogo team={competition} className="size-12" />
                                    <span className="min-w-0">
                                    <span className="block break-words font-bold leading-snug">
                                        {competition.name}
                                    </span>
                                    <span className="block text-sm text-ink-muted">
                                        {getCompetitionFactLabels(competition).join(" · ")}
                                    </span>
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}

            {clubs.length > 0 ? (
                <section aria-labelledby="alex-clubs">
                    <SectionHeading id="alex-clubs" title={`أندية الإسكندرية (${clubsTotal})`} href={routes.clubs} />
                    <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {clubs.map((club) => (
                            <li key={club.id}>
                                <ClubCard club={club} />
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}
        </div>
    );
}

export default function AlexandriaPage() {
    return (
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <PageBanner
                image={artworkForSeed("alexandria")}
                title="إسكندرية"
                description="بطولات وأندية كرة السلة في الإسكندرية، من الناشئين إلى الرجال والسيدات."
            />
            <Suspense fallback={<SectionSkeleton cards={4} gridClassName="md:grid-cols-2" />}>
                <AlexandriaContent />
            </Suspense>
        </main>
    );
}
