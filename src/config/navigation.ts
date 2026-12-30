import { routes } from "@/lib/routes";

export type NavItem = {
    label: string;
    href: string;
};

/**
 * The single active nav href for a pathname, or null when the page is not
 * in the nav (contact, about, legal...). Longest match wins, so a parent
 * section can never stay lit next to its child, and a page outside the
 * nav lights nothing instead of leaving the previous section underlined.
 */
export function activeNavHref(
    pathname: string | null | undefined,
    items: readonly NavItem[],
): string | null {
    if (!pathname) return null;
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
    let winner: string | null = null;
    for (const item of items) {
        const matches =
            item.href === "/"
                ? path === "/"
                : path === item.href || path.startsWith(`${item.href}/`);
        if (matches && (winner === null || item.href.length > winner.length)) {
            winner = item.href;
        }
    }
    return winner;
}

// Main navigation, in the same order as the approved design.
export const mainNav: readonly NavItem[] = [
    { label: "الرئيسية", href: routes.home },
    { label: "المباريات", href: routes.matches },
    { label: "البطولات", href: routes.competitions },
    { label: "المناطق", href: routes.zones },
    { label: "الفرق", href: routes.teams },
    { label: "الأندية", href: routes.clubs },
    // Venues sit before the hidden-until-data sections so the page is
    // visible in the header, not buried at the end (2026-12-23 review).
    { label: "الملاعب", href: routes.venues },
    { label: "الإحصائيات", href: routes.u14CairoFinalsStats },
    { label: "متابعاتي", href: routes.following },
    { label: "اللاعبون", href: routes.players },
    { label: "المدربون", href: routes.coaches },
];

// Header split (2026-12-29): only the links a visitor needs at a glance stay
// visible; everything else lives in the "المزيد" dropdown, so new pages can
// be added there without crowding the header again.
export const headerNav: readonly NavItem[] = [
    { label: "الرئيسية", href: routes.home },
    { label: "المباريات", href: routes.matches },
    { label: "البطولات", href: routes.competitions },
    { label: "الفرق", href: routes.teams },
    { label: "الأندية", href: routes.clubs },
    { label: "الأخبار", href: routes.news },
    { label: "متابعاتي", href: routes.following },
];

export const moreNav: readonly NavItem[] = [
    { label: "المناطق", href: routes.zones },
    { label: "الملاعب", href: routes.venues },
    { label: "الإحصائيات", href: routes.u14CairoFinalsStats },
    { label: "اللاعبون", href: routes.players },
    { label: "المدربون", href: routes.coaches },
];

// Browse links: the main links plus the news page. Used by the footer and the mobile menu.
export const footerNav: readonly NavItem[] = [...mainNav, { label: "الأخبار", href: routes.news }];

type NavAvailability = {
    hasPlayers: boolean;
    hasCoaches: boolean;
    hasVenues: boolean;
};

/**
 * Hides sections that have no data in the selected dataset (players and
 * coaches are empty in the imported data; venues have 108 records and show
 * in the header and footer), so navigation never leads to
 * an empty page. The pages themselves stay reachable by URL and explain the
 * empty state gracefully.
 */
export function filterNavByAvailability(
    items: readonly NavItem[],
    availability: NavAvailability,
): NavItem[] {
    return items.filter((item) => {
        if (item.href === routes.players) return availability.hasPlayers;
        if (item.href === routes.coaches) return availability.hasCoaches;
        if (item.href === routes.venues) return availability.hasVenues;
        return true;
    });
}

// Community services mirrored from the client's site: registration forms,
// opportunities, learning, history and the Alexandria section.
export const servicesNav: readonly NavItem[] = [
    { label: "أكاديمية العودة للسلة", href: routes.academy },
    { label: "ارجع للباسكت", href: routes.returnToBasket },
    { label: "سجّل نفسك في الدليل", href: routes.register },
    { label: "سجّل ملعبك أو أكاديميتك", href: routes.registerVenue },
    { label: "الفرص", href: routes.opportunities },
    { label: "انشر فرصة", href: routes.postOpportunity },
    { label: "تعلّم كرة السلة", href: routes.learn },
    { label: "التاريخ والأساطير", href: routes.history },
    { label: "إسكندرية", href: routes.alexandria },
];

// Information pages, shown in the footer.
export const aboutNav: readonly NavItem[] = [
    { label: "من نحن", href: routes.about },
    { label: "الأسئلة الشائعة", href: routes.faq },
    { label: "تواصل معنا", href: routes.contact },
];

/**
 * The contact link is hidden until the client supplies a real contact
 * method (email/phone/WhatsApp in siteConfig): navigation must not lead
 * to a page with no way to make contact. The page itself stays reachable
 * by URL and says plainly that no contact data is published yet.
 */
export function filterAboutNav(hasContactMethod: boolean): NavItem[] {
    return aboutNav.filter((item) => hasContactMethod || item.href !== routes.contact);
}

// Legal pages, shown in the bottom bar of the footer.
export const legalNav: readonly NavItem[] = [
    { label: "سياسة الخصوصية", href: routes.privacy },
    { label: "الشروط والأحكام", href: routes.terms },
];
