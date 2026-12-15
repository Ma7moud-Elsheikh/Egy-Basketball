import Link from "next/link";
import { PinIcon } from "@/components/ui/icons";
import { routes } from "@/lib/routes";
import type { VenueView } from "@/types";

// A venue entry that links to the venue page.
export function VenueCard({ venue }: { venue: VenueView }) {
    const location = [venue.area, venue.governorate.name].filter(Boolean).join(" · ");

    return (
        <Link
            href={routes.venue(venue.slug)}
            className="surface-solid rounded-card flex min-h-20 items-center gap-4 p-4 transition-colors hover:bg-navy-700"
        >
            <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand"
            >
                <PinIcon className="size-6" />
            </span>
            <span className="min-w-0">
                <span className="block truncate font-bold">{venue.name}</span>
                <span className="block truncate text-sm text-ink-muted">{venue.address}</span>
                <span className="block truncate text-sm text-ink-muted">{location}</span>
            </span>
        </Link>
    );
}
