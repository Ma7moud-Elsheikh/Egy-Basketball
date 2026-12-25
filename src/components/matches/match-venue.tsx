import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PinIcon } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/states";
import { VenueMap } from "@/components/venues/venue-map";
import { routes } from "@/lib/routes";
import type { Venue } from "@/types";
import { getMapLink, hasCoordinates } from "@/lib/maps";

// "Venue" tab: where the match is played. A published venue name with no
// venue record yet is still shown as documented text (2026-12-23 review:
// today's matches read "to be announced" although the name was known).
export function MatchVenue({
    venue,
    venueName,
}: {
    venue: Venue | null;
    venueName?: string | null;
}) {
    if (!venue) {
        if (venueName) {
            return (
                <Card variant="solid" className="flex flex-col gap-2 p-5">
                    <h3 className="text-lg font-bold">{venueName}</h3>
                    <p className="text-ink-muted">
                        اسم الملعب كما هو منشور مع المباراة؛ صفحة الملعب وخريطته
                        ستظهران فور توفر بياناتهما.
                    </p>
                </Card>
            );
        }
        return (
            <EmptyState
                icon={<PinIcon className="size-7" />}
                title="لم يُحدَّد الملعب بعد"
                description="سيظهر موقع الملعب هنا فور تحديده."
            />
        );
    }

    const mapLink = getMapLink(venue);

    return (
        <Card variant="solid" className="flex flex-col gap-5 p-5">
            <div>
                <h3 className="text-lg font-bold">
                    <Link
                        href={routes.venue(venue.slug)}
                        className="underline-offset-4 hover:text-brand hover:underline"
                    >
                        {venue.name}
                    </Link>
                </h3>
                <p className="mt-1 text-ink-muted">
                    {venue.address}
                    {venue.area ? ` · ${venue.area}` : ""}
                </p>
            </div>

            {hasCoordinates(venue) ? (
                <VenueMap
                    latitude={venue.latitude}
                    longitude={venue.longitude}
                    name={venue.name}
                />
            ) : (
                <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-card border border-white/10 bg-navy-700 text-ink-muted">
                    <PinIcon className="size-10 text-white/30" />
                    <span className="text-sm">موقع الملعب على الخريطة غير متاح</span>
                </div>
            )}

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
        </Card>
    );
}
