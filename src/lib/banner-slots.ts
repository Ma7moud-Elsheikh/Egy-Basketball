import { zoneBannerByGovernorateName } from "@/lib/cinematic-banners";
import { routes } from "@/lib/routes";

// Single registry of every banner-override slot (Phase 3, 2027-01-01).
//
// Before this, the dashboard listed 11 zone slots + 6 service slots,
// but only two display sites read them (zone cards on /zones and the
// home service cards): a banner saved for «الفرص» or «تعلّم كرة
// السلة» never appeared on those pages, which rendered fixed artwork.
// Now the dashboard, the home cards, the zone cards and every service
// destination page all read THIS list, so a slot cannot exist in the
// dashboard without a display site, and a display site cannot read a
// key the dashboard does not offer. Each slot records where it shows;
// the dashboard prints that next to the upload field, and the admin
// content route revalidates exactly the placement paths below.
//
// Keys keep their stored format ("zone:<slug>" / "service:<title>")
// so banners already saved in Neon keep working untouched.

export type BannerPlacement = {
    /** Public path that renders this slot (revalidated on save). */
    path: string;
    /** Arabic description of the spot, shown in the dashboard. */
    label: string;
};

export type BannerSlot = {
    key: string;
    /** Dashboard field label. */
    label: string;
    /** Built-in image shown while no override is saved. */
    defaultImage?: string;
    placements: readonly BannerPlacement[];
};

export function zoneBannerKey(slug: string): string {
    return `zone:${slug}`;
}

export function serviceBannerKey(title: string): string {
    return `service:${title}`;
}

export type ZoneBannerSlot = BannerSlot & { name: string; slug: string };

// The 11 governorates in the imported data (src/data/imported/
// governorates.json). A governorate added later in the dashboard gets
// a /zones card keyed zone:<its slug> automatically, but no dashboard
// slot until it is added here — banner-slots.test.ts pins this list
// to the imported governorates so the two cannot drift silently.
const ZONES: readonly (readonly [string, string])[] = [
    ["القاهرة", "gov-93019aa0"],
    ["الإسكندرية", "gov-a26da63f"],
    ["الجيزة", "gov-593d7ba1"],
    ["الشرقية", "gov-70eaaa7f"],
    ["الغربية", "gov-12aecc71"],
    ["أسيوط", "gov-d9089b01"],
    ["قنا", "gov-b9f26db1"],
    ["الدقهلية", "gov-c4e48a82"],
    ["الإسماعيلية", "gov-20c0f2ee"],
    ["البحيرة", "gov-b7530320"],
    ["بورسعيد", "gov-611cd8e7"],
];

export const ZONE_BANNER_SLOTS: readonly ZoneBannerSlot[] = ZONES.map(([name, slug]) => ({
    name,
    slug,
    key: zoneBannerKey(slug),
    label: `بانر منطقة ${name}`,
    defaultImage: zoneBannerByGovernorateName[name],
    placements: [{ path: routes.zones, label: `كارت منطقة ${name} في صفحة المناطق` }],
}));

export type ServiceBannerSlot = BannerSlot & { title: string; href: string };

const HOME_CARD: BannerPlacement = { path: routes.home, label: "كارت الخدمة في الصفحة الرئيسية" };

export const SERVICE_BANNER_SLOTS: readonly ServiceBannerSlot[] = [
    {
        title: "أكاديمية العودة للسلة",
        href: routes.academy,
        key: serviceBannerKey("أكاديمية العودة للسلة"),
        label: "بانر خدمة أكاديمية العودة للسلة",
        defaultImage: "/images/services/academy.webp",
        placements: [
            HOME_CARD,
            { path: routes.academy, label: "بانر صفحة حجز تقييم الأكاديمية" },
        ],
    },
    {
        title: "ارجع للباسكت",
        href: routes.returnToBasket,
        key: serviceBannerKey("ارجع للباسكت"),
        label: "بانر خدمة ارجع للباسكت",
        defaultImage: "/images/services/return-to-basket.webp",
        placements: [HOME_CARD, { path: routes.returnToBasket, label: "بانر صفحة التسجيل" }],
    },
    {
        title: "سجّل نفسك في الدليل",
        href: routes.register,
        key: serviceBannerKey("سجّل نفسك في الدليل"),
        label: "بانر خدمة سجّل نفسك في الدليل",
        defaultImage: "/images/services/register-directory.webp",
        placements: [HOME_CARD, { path: routes.register, label: "بانر صفحة التسجيل في الدليل" }],
    },
    {
        title: "سجّل ملعبك أو أكاديميتك",
        href: routes.registerVenue,
        key: serviceBannerKey("سجّل ملعبك أو أكاديميتك"),
        label: "بانر خدمة سجّل ملعبك أو أكاديميتك",
        defaultImage: "/images/services/register-venue.webp",
        placements: [HOME_CARD, { path: routes.registerVenue, label: "بانر صفحة تسجيل الملعب" }],
    },
    {
        title: "الفرص",
        href: routes.opportunities,
        key: serviceBannerKey("الفرص"),
        label: "بانر خدمة الفرص",
        defaultImage: "/images/services/opportunities.webp",
        placements: [
            HOME_CARD,
            { path: routes.opportunities, label: "بانر صفحة الفرص" },
            { path: routes.postOpportunity, label: "بانر صفحة نشر فرصة" },
        ],
    },
    {
        title: "تعلّم كرة السلة",
        href: routes.learn,
        key: serviceBannerKey("تعلّم كرة السلة"),
        label: "بانر خدمة تعلّم كرة السلة",
        defaultImage: "/images/services/learn.webp",
        placements: [HOME_CARD, { path: routes.learn, label: "بانر صفحة تعلّم كرة السلة" }],
    },
];

export const ALL_BANNER_SLOTS: readonly BannerSlot[] = [
    ...ZONE_BANNER_SLOTS,
    ...SERVICE_BANNER_SLOTS,
];

const SLOT_BY_KEY = new Map(ALL_BANNER_SLOTS.map((slot) => [slot.key, slot]));

export function bannerSlotByKey(key: string): BannerSlot | undefined {
    return SLOT_BY_KEY.get(key);
}

export function isBannerSlotKey(key: string): boolean {
    return SLOT_BY_KEY.has(key);
}

/** Saved override keys with no display site (legacy/unknown slots). */
export function unknownBannerKeys(overrides: Record<string, string>): string[] {
    return Object.keys(overrides).filter((key) => !isBannerSlotKey(key));
}

/** «مواضع الظهور: ...» line printed in the dashboard slot. */
export function bannerPlacementSummary(slot: BannerSlot): string {
    const spots = slot.placements.map((placement) => `${placement.label} (${placement.path})`);
    return `مواضع الظهور: ${spots.join(" + ")}.`;
}

/**
 * Every public path that renders a banner slot. The admin content
 * route revalidates these after a banner save so destination pages
 * pick the new image up immediately, not only / and /zones.
 */
export const BANNER_REVALIDATE_PATHS: readonly string[] = [
    ...new Set(ALL_BANNER_SLOTS.flatMap((slot) => slot.placements.map((p) => p.path))),
];

/**
 * Local-only banners that never reached the database (saved while
 * the dashboard was still resolving database mode, round 4). They
 * are not live; the dashboard surfaces them as unpublished with an
 * explicit publish action. A local value identical to the database
 * value is already published and excluded.
 */
export function unpublishedLocalBanners(
    local: Record<string, string>,
    database: Record<string, string>,
): Record<string, string> {
    return Object.fromEntries(
        Object.entries(local).filter(([key, value]) => value && database[key] !== value),
    );
}
