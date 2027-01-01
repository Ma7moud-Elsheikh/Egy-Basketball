import Link from "next/link";
import { EntityArtwork } from "@/components/ui/entity-artwork";
import { routes } from "@/lib/routes";
import type { VenueView } from "@/types";

// A venue entry that links to the venue page.
export function VenueCard({ venue }: { venue: VenueView }) {
    const location = [venue.area, venue.governorate.name].filter(Boolean).join(" · ");

    return (
        <Link
            href={routes.venue(venue.slug)}
            className="surface-solid rounded-card flex h-full min-h-20 items-center gap-4 p-4 transition-colors hover:bg-navy-700"
        >
            <EntityArtwork
                seed={venue.name}
                src={venue.imageUrl}
                className="h-14 w-20 shrink-0"
                sizes="80px"
                imageClassName="object-cover object-right"
            />
            <span className="min-w-0">
                <span title={venue.name} className="block line-clamp-2 break-words font-bold">
                    {venue.name}
                </span>
                <span
                    title={venue.address ?? undefined}
                    className="block line-clamp-2 break-words text-sm text-ink-muted"
                >
                    {venue.address}
                </span>
                <span
                    title={location}
                    className="block line-clamp-2 break-words text-sm text-ink-muted"
                >
                    {location}
                </span>
            </span>
        </Link>
    );
}
