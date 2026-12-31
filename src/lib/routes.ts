// Central route table. Use these helpers instead of hard-coded paths,
// so every link in the app stays consistent and easy to change.

// Encode dynamic segments so Arabic or special characters stay safe in URLs.
const segment = (value: string): string => encodeURIComponent(value);

export const routes = {
    home: "/",

    matches: "/matches",
    match: (id: string) => `/matches/${segment(id)}`,

    competitions: "/competitions",

    zones: "/zones",
    competition: (slug: string) => `/competitions/${segment(slug)}`,

    teams: "/teams",
    team: (slug: string) => `/teams/${segment(slug)}`,

    clubs: "/clubs",
    club: (slug: string) => `/clubs/${segment(slug)}`,

    following: "/following",

    players: "/players",
    player: (id: string) => `/players/${segment(id)}`,

    coaches: "/coaches",
    coach: (id: string) => `/coaches/${segment(id)}`,

    venues: "/venues",
    venue: (slug: string) => `/venues/${segment(slug)}`,

    news: "/news",
    article: (slug: string) => `/news/${segment(slug)}`,

    search: "/search",

    stats: "/stats",
    statsPage: (slug: string) => `/stats/${segment(slug)}`,
    u14CairoFinalsStats: "/stats/u14-cairo-finals",

    opportunities: "/opportunities",
    postOpportunity: "/opportunities/post",
    learn: "/learn",
    history: "/history",
    alexandria: "/alexandria",

    academy: "/register/academy",
    returnToBasket: "/register/return-to-basket",
    register: "/register",
    registerVenue: "/register/venue",

    about: "/about",
    contact: "/contact",
    faq: "/faq",
    privacy: "/privacy",
    terms: "/terms",
} as const;
