// Single source of truth for site-wide text and links.
// Anything shown in the header, footer or metadata should come from here.

/**
 * Public URL of the site.
 * 1. NEXT_PUBLIC_SITE_URL wins when it is set (use it for the real domain).
 * 2. On Vercel production, the production domain of the project is used.
 * 3. On Vercel previews, the URL of that deployment is used.
 * 4. Otherwise: local development.
 * The Vercel variables are only available when "system environment variables" are exposed in the project settings.
 */
function resolveSiteUrl(): string {
    if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;

    if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
        return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
    }
    if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;

    return "http://localhost:3000";
}

export const siteConfig = {
    name: "Egy Basketball",
    taglineEn: "Everything Basketball in Egypt",
    taglineAr: "كل ما يخص كرة السلة المصرية في مكان واحد",
    // Decorative hero slogan. It is drawn by src/components/home/hero-slogan.tsx.
    heroSlogan: "More Than Just Games",
    footerSlogan: "كرة السلة المصرية .. شغف لا ينتهي",
    description:
        "تابع مباريات ونتائج وترتيب بطولات كرة السلة في مصر، مع الفرق والملاعب والمدربين في مكان واحد.",

    url: resolveSiteUrl(),

    // Language and region used by Open Graph (link previews).
    ogLocale: "ar_EG",

    // Egypt time zone. All match times are displayed in this zone.
    timeZone: "Africa/Cairo",

    // Locale used for date and number formatting.
    // The `-u-nu-latn` extension forces Western digits (0-9) instead of Arabic-Indic digits.
    formatLocale: "ar-EG-u-nu-latn",

    // First copyright year. The footer shows "2026–{current}" once Cairo's
    // year moves past it; the current year is read at request time inside
    // a small <Suspense> boundary (Cache Components forbids clock reads in
    // the static shell).
    copyrightStartYear: 2026,

    // Footer credit: "Made with <name>", where the name links to the portfolio.
    credit: {
        label: "Made with",
        name: "Mahmoud Elsheikh",
        url: "https://mahmoud-elsheikh.vercel.app",
    },

    // Contact details supplied by Mahmoud on 2026-12-18.
    // They appear in the footer and on the contact page.
    contact: {
        email: "elhossien@egybasketball.com" as string | null,
        phone: "01019888736" as string | null,
        whatsapp: "+201019888736" as string | null,
    },

    // The client's WhatsApp channel, supplied by Mahmoud on 2026-12-18.
    // It is also listed in socialLinks below so it renders in the footer
    // and on the contact page.
    whatsappChannelUrl: "https://whatsapp.com/channel/0029VbEI2bnEAKWAJflsKr16" as string | null,

    // Social links supplied by Mahmoud on 2026-12-18.
    socialLinks: [
        { platform: "facebook", url: "https://www.facebook.com/EGYbasketballl" },
        { platform: "whatsapp", url: "https://whatsapp.com/channel/0029VbEI2bnEAKWAJflsKr16" },
        { platform: "x", url: "https://x.com/egy_basketball" },
    ] as ReadonlyArray<{
        platform: "facebook" | "x" | "instagram" | "youtube" | "whatsapp";
        url: string;
    }>,

    // Dates shown on the legal pages. Update the matching one whenever that
    // page changes (privacy rewritten for truthfulness in batch 3).
    legal: { lastUpdated: "ديسمبر 2026", privacyLastUpdated: "31 ديسمبر 2026" },

    seo: {
        // Master switch for search engines. It is OFF unless NEXT_PUBLIC_ALLOW_INDEXING is "true".
        // While it is off, every page is "noindex" and robots.txt blocks all crawlers.
        // The site shows fake data today: turn it on only at the real launch.
        allowIndexing: process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true",

        // PRIVACY: many players are under 18. While this is false, the player list and the
        // player pages are hidden from search engines and left out of the sitemap.
        // Turn it on only after the client approves it.
        indexPlayerPages: false as boolean,
    },
} as const;
