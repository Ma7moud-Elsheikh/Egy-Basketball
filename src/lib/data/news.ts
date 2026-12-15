import type { NewsCategory, NewsFilters, NewsView, Page, PageParams } from "@/types";
import { paginate } from "./paginate";
import { includesQuery } from "./query";
import { buildNewsView, loadNews, newsCategories } from "./store";

/** Lists news, newest first. */
export async function getNews(
    filters: NewsFilters = {},
    page: PageParams = {},
): Promise<Page<NewsView>> {
    const items = (await loadNews())
        .filter(
            (article) =>
                (!filters.categoryId || article.categoryId === filters.categoryId) &&
                (!filters.competitionId || article.competitionId === filters.competitionId) &&
                (!filters.clubId || article.clubId === filters.clubId) &&
                (!filters.teamId || article.teamId === filters.teamId),
        )
        .map(buildNewsView)
        .filter((article) =>
            includesQuery(filters.query, article.title, article.excerpt, article.body),
        );

    return paginate(items, page);
}

/** The newest articles, for cards on the home page. */
export async function getLatestNews(limit = 3): Promise<NewsView[]> {
    return (await getNews({}, { limit })).items;
}

export async function getArticleBySlug(slug: string): Promise<NewsView | null> {
    const article = (await loadNews()).find((item) => item.slug === slug);
    return article ? buildNewsView(article) : null;
}

export async function getNewsCategories(): Promise<NewsCategory[]> {
    return [...newsCategories];
}
