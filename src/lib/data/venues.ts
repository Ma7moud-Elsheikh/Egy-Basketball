import type { Page, PageParams, VenueFilters, VenueView } from "@/types";
import { paginate } from "./paginate";
import { compareNames, includesQuery } from "./query";
import { buildVenueView, venues } from "./store";

/**
 * Every venue matching the filters, sorted by name, with no page cap.
 * The imported dataset has 108 venues — more than the 100-item page cap —
 * so filter option lists and the venues page's load-more must use this,
 * otherwise the last venues can never be shown or selected
 * (2026-12-25 live-review defect).
 */
export async function getAllVenues(filters: VenueFilters = {}): Promise<VenueView[]> {
    return venues
        .filter((venue) => !filters.governorateId || venue.governorateId === filters.governorateId)
        .map(buildVenueView)
        .filter((venue) =>
            includesQuery(filters.query, venue.name, venue.address, venue.area, venue.governorate.name),
        )
        .sort((a, b) => compareNames(a.name, b.name));
}

/** Lists venues, sorted by name. */
export async function getVenues(
    filters: VenueFilters = {},
    page: PageParams = {},
): Promise<Page<VenueView>> {
    return paginate(await getAllVenues(filters), page);
}

export async function getVenueBySlug(slug: string): Promise<VenueView | null> {
    const venue = venues.find((item) => item.slug === slug);
    return venue ? buildVenueView(venue) : null;
}
