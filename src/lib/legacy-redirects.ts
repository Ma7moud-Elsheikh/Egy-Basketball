// Permanent redirects for legacy URLs that circulated from older versions
// of the site (found as 404s in the 2026-12-25 review). Every destination
// was verified to exist before adding its redirect:
// - /competitions/premier-men is a real competition slug in the imported
//   data (the old "premier-league-men" slug never existed in the data).
// - /zones, /register/venue and /register/return-to-basket are real pages.
// Imported by next.config.ts; audited by scripts/audit-sitemap.mjs and
// covered by src/lib/data/sitemap.test.ts. Keep this list append-only:
// removing an entry re-breaks any shared link that uses the old URL.

export type LegacyRedirect = {
    source: string;
    destination: string;
    permanent: true;
};

export const legacyRedirects: LegacyRedirect[] = [
    {
        source: "/competitions/premier-league-men",
        destination: "/competitions/premier-men",
        permanent: true,
    },
    { source: "/zones/cairo", destination: "/zones", permanent: true },
    {
        source: "/register/venue-academy",
        destination: "/register/venue",
        permanent: true,
    },
    {
        source: "/register/back-to-basketball",
        destination: "/register/return-to-basket",
        permanent: true,
    },
];
