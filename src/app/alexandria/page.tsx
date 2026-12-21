import { ClubCard } from "@/components/clubs/club-card";
import { SectionSkeleton } from "@/components/home/section-skeleton";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import { getClubs, getGovernorates, getZones } from "@/lib/data";
import { getCompetitionFactLabels } from "@/lib/labels";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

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
    const clubs = governorate
        ? (await getClubs({ governorateId: governorate.id }, { limit: 24 })).items
        : [];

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
                                    className="surface-solid rounded-card flex min-h-16 flex-col justify-center gap-1 p-4 transition-colors hover:bg-navy-700"
                                >
                                    <span className="wrap-break-word font-bold leading-snug">
                                        {competition.name}
                                    </span>
                                    <span className="text-sm text-ink-muted">
                                        {getCompetitionFactLabels(competition).join(" · ")}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}

            {clubs.length > 0 ? (
                <section aria-labelledby="alex-clubs">
                    <SectionHeading id="alex-clubs" title="أندية الإسكندرية" href={routes.clubs} />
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
            <h1 className="font-display text-4xl sm:text-5xl">إسكندرية</h1>
            <p className="mt-2 max-w-3xl leading-8 text-ink-muted">
                بطولات وأندية كرة السلة في الإسكندرية، من الناشئين إلى الرجال والسيدات.
            </p>
            <Suspense fallback={<SectionSkeleton cards={4} gridClassName="md:grid-cols-2" />}>
                <AlexandriaContent />
            </Suspense>
        </main>
    );
}
