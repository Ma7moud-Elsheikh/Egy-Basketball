// Pure ordering/visibility rules for public news lists, kept apart from
// news.ts so they can be unit-tested without the store or Next.js.
//
// Phase 4 (2026-12-31 review): getNews used to rely on the adapter/store
// handing it articles newest-first. A dashboard article dated today could
// then miss the home page's top 3 while showing on /news, and a
// future-dated (scheduled) article appeared in public lists immediately.
// The list reader now sorts explicitly and hides future-dated articles
// until their publish time arrives; the dashboard reads its own list and
// still sees them.

type DatedArticle = { id: string; publishedAt: string };

/** Newest first; ties break by id so the order is stable. Returns a copy. */
export function sortNewsNewestFirst<T extends DatedArticle>(articles: readonly T[]): T[] {
    return [...articles].sort(
        (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || a.id.localeCompare(b.id),
    );
}

/** True once the article's publish time has arrived (invalid dates stay hidden). */
export function isNewsPublished(article: DatedArticle, now: Date): boolean {
    const publishedAt = Date.parse(article.publishedAt);
    return Number.isFinite(publishedAt) && publishedAt <= now.getTime();
}

/** The articles a public list may show right now, newest first. */
export function selectPublicNews<T extends DatedArticle>(articles: readonly T[], now: Date): T[] {
    return sortNewsNewestFirst(articles.filter((article) => isNewsPublished(article, now)));
}
