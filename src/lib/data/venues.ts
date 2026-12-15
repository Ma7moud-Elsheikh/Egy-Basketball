import type { Page, PageParams, VenueFilters, VenueView } from "@/types";
import { paginate } from "./paginate";
import { compareNames, includesQuery } from "./query";
import { buildVenueView, venues } from "./store";

/** Lists venues, sorted by name. */
export async function getVenues(
    filters: VenueFilters = {},
    page: PageParams = {},
): Promise<Page<VenueView>> {
    const items = venues
        .filter((venue) => !filters.governorateId || venue.governorateId === filters.governorateId)
        .map(buildVenueView)
        .filter((venue) =>
            includesQuery(filters.query, venue.name, venue.address, venue.area, venue.governorate.name),
        )
        .sort((a, b) => compareNames(a.name, b.name));

    return paginate(items, page);
}

export async function getVenueBySlug(slug: string): Promise<VenueView | null> {
    const venue = venues.find((item) => item.slug === slug);
    return venue ? buildVenueView(venue) : null;
}
