import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SectionSkeleton } from "@/components/home/section-skeleton";
import { buttonClasses } from "@/components/ui/button";
import { FactList, type Fact } from "@/components/ui/fact-list";
import { PinIcon } from "@/components/ui/icons";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { getVenueBySlug } from "@/lib/data";
import { formatNumber } from "@/lib/format";
import { courtTypeLabels } from "@/lib/labels";
import { getMapLink, hasCoordinates } from "@/lib/maps";
import { VenueMap } from "./venue-map";
import { VenueMatches } from "./venue-matches";
import { VenueStats } from "./venue-stats";

// Content of the venue page. It reads the route params, so the page wraps it in <Suspense>.
// Optional details (type, capacity, surface, facilities, hours, description) are shown
// only when the venue has them.
export async function VenuePageContent({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;

    const venue = await getVenueBySlug(slug);
    if (!venue) notFound();

    const mapLink = getMapLink(venue);
    const facilities = venue.facilities ?? [];

    const facts: Fact[] = [
        { label: "النوع", value: venue.courtType ? courtTypeLabels[venue.courtType] : null },
        {
            label: "السعة",
            value: venue.capacity ? `${formatNumber(venue.capacity)} متفرج` : null,
        },
        { label: "الأرضية", value: venue.surface },
        { label: "مواعيد العمل", value: venue.openingHours },
        { label: "العنوان", value: venue.address },
        { label: "المنطقة", value: venue.area },
        { label: "المحافظة", value: venue.governorate.name },
    ];

    return (
        <>
            <header className="glass-strong rounded-panel p-5 sm:p-8">
                <div className="flex items-start gap-4">
                    <span
                        aria-hidden="true"
                        className="hidden size-14 shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand sm:flex"
                    >
                        <PinIcon className="size-7" />
                    </span>
                    <div className="min-w-0">
                        <h1 className="font-display text-3xl leading-tight sm:text-5xl">
                            {venue.name}
                        </h1>
                        <p className="mt-2 text-ink-soft">{venue.address}</p>
                        <div className="mt-4 flex flex-wrap gap-2">
                            {[
                                venue.courtType ? courtTypeLabels[venue.courtType] : null,
                                venue.area,
                                venue.governorate.name,
                            ]
                                .filter((label): label is string => Boolean(label))
                                .map((label) => (
                                    <span
                                        key={label}
                                        className="rounded-chip bg-white/10 px-3 py-1 text-sm text-ink-soft"
                                    >
                                        {label}
                                    </span>
                                ))}
                        </div>
                    </div>
                </div>
            </header>

            <section aria-labelledby="venue-info-title" className="mt-10">
                <SectionHeading id="venue-info-title" title="معلومات الملعب" />

                {venue.description ? (
                    <p className="mt-4 max-w-3xl leading-8 text-ink-soft">{venue.description}</p>
                ) : null}

                <FactList facts={facts} className="mt-4" />

                {facilities.length > 0 ? (
                    <div className="mt-6">
                        <h3 className="font-bold">المرافق</h3>
                        <ul className="mt-3 flex flex-wrap gap-2">
                            {facilities.map((facility) => (
                                <li
                                    key={facility}
                                    className="rounded-chip border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-ink-soft"
                                >
                                    <span aria-hidden="true" className="text-brand">
                                        ●
                                    </span>{" "}
                                    {facility}
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : null}
            </section>

            <Suspense fallback={null}>
                <VenueStats venueId={venue.id} />
            </Suspense>

            <section aria-labelledby="venue-map-title" className="mt-12">
                <SectionHeading id="venue-map-title" title="الموقع" />

                <div className="mt-4 flex flex-col gap-4">
                    {hasCoordinates(venue) ? (
                        <VenueMap
                            latitude={venue.latitude}
                            longitude={venue.longitude}
                            name={venue.name}
                        />
                    ) : (
                        <EmptyState
                            icon={<PinIcon className="size-7" />}
                            title="إحداثيات الملعب غير مسجلة بعد"
                            description="لسه ما وصلناش موقع دقيق للملعب ده، فمش هنحط نقطة تخمينية على الخريطة. تقدر تدور عليه باسمه في خرائط جوجل من الزرار اللي تحت."
                        />
                    )}

                    {!mapLink ? (
                        <div>
                            <a
                                href={`https://www.google.com/maps/search/${encodeURIComponent(`${venue.name} ${venue.governorate.name}`)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={buttonClasses("secondary")}
                            >
                                البحث عن الملعب في خرائط جوجل
                                <span className="sr-only"> (يفتح في تبويب جديد)</span>
                            </a>
                        </div>
                    ) : null}
                    {mapLink ? (
                        <div>
                            <a
                                href={mapLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={buttonClasses("secondary")}
                            >
                                فتح في خرائط جوجل
                                <span className="sr-only"> (يفتح في تبويب جديد)</span>
                            </a>
                        </div>
                    ) : null}
                </div>
            </section>

            <div className="mt-12">
                <Suspense fallback={<SectionSkeleton cards={2} gridClassName="md:grid-cols-2" />}>
                    <VenueMatches venueId={venue.id} />
                </Suspense>
            </div>
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function VenuePageSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="h-40 w-full rounded-panel" />
            <Skeleton className="mt-10 h-9 w-48" />
            <Skeleton className="mt-4 h-56 w-full rounded-card" />
        </div>
    );
}
