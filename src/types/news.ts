import type { ID, ISODateTime } from "./common";

export type NewsCategory = {
    id: ID;
    slug: string;
    name: string;
};

export type NewsArticle = {
    id: ID;
    slug: string;
    title: string;
    /** Short summary shown in cards. */
    excerpt: string;
    /** Full text for articles written on the platform. Null for external links. */
    body: string | null;
    categoryId: ID;
    /** Optional links so an article can surface on its competition/club/team page. */
    competitionId: ID | null;
    clubId: ID | null;
    teamId: ID | null;
    imageUrl: string | null;
    publishedAt: ISODateTime;
    /** Original publisher when the article comes from another website. */
    sourceName: string | null;
    sourceUrl: string | null;
};
