import { normalizeSearchText } from "@/lib/text";
import { getNow } from "@/lib/time";
import type { NewsCategory, NewsFilters, NewsView, Page, PageParams } from "@/types";
import { dedupeByKey } from "./dedupe";
import { selectPublicNews } from "./news-list";
import { paginate } from "./paginate";
import { scoreQuery } from "./query";
// News readers use the full store (core + news slices reassembled);
// see getStoreWithNews in store.ts. Pages that never import this
// module do not depend on the news cache tag.
import { getStoreWithNews } from "./store";

/** Lists news, newest first. */
export async function getNews(
    filters: NewsFilters = {},
    page: PageParams = {},
): Promise<Page<NewsView>> {
    const { buildNewsView, loadNews } = await getStoreWithNews();
    // Public lists only: newest first by an explicit sort here (never the
    // adapter's order), and future-dated articles stay hidden until their
    // publish time. This one reader backs the home page, /news, search,
    // club news and related articles, so they can never disagree.
    const scored = selectPublicNews(await loadNews(), await getNow())
        .filter(
            (article) =>
                (!filters.categoryId || article.categoryId === filters.categoryId) &&
                (!filters.competitionId || article.competitionId === filters.competitionId) &&
                (!filters.clubId || article.clubId === filters.clubId) &&
                (!filters.teamId || article.teamId === filters.teamId),
        )
        .map((article) => ({
            article,
            // Title beats excerpt beats a passing mention in the body, so
            // search stops surfacing unrelated articles first.
            score:
                scoreQuery(filters.query, [
                    { text: article.title, weight: 3 },
                    { text: article.excerpt, weight: 2 },
                    { text: article.body, weight: 1 },
                ]) ?? -1,
        }))
        .filter((entry) => entry.score >= 0);

    if (filters.query) {
        scored.sort(
            (a, b) =>
                b.score - a.score ||
                Date.parse(b.article.publishedAt) - Date.parse(a.article.publishedAt),
        );
    }
    // A duplicated article (same title imported twice) is shown once;
    // both records keep their own page by slug. Newest copy wins because
    // the list is already newest-first / relevance-ranked here.
    const items = dedupeByKey(
        scored.map((entry) => entry.article),
        (article) => normalizeSearchText(article.title),
    );

    const result = paginate(items, page);
    return { items: result.items.map(buildNewsView), nextCursor: result.nextCursor };
}

/** The newest articles, for cards on the home page. */
export async function getLatestNews(limit = 3): Promise<NewsView[]> {
    return (await getNews({}, { limit })).items;
}

export async function getArticleBySlug(slug: string): Promise<NewsView | null> {
    const { buildNewsView, loadNews } = await getStoreWithNews();
    const article = (await loadNews()).find((item) => item.slug === slug);
    return article ? buildNewsView(article) : null;
}

export async function getNewsCategories(): Promise<NewsCategory[]> {
    const { newsCategories } = await getStoreWithNews();
    return [...newsCategories];
}
