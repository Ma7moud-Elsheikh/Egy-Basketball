import { NewsCard } from "@/components/news/news-card";
import { Stagger } from "@/components/motion/stagger";
import { SectionHeading } from "@/components/ui/section-heading";
import { EmptyState } from "@/components/ui/states";
import { getLatestNews } from "@/lib/data";
import { routes } from "@/lib/routes";

export async function LatestNews() {
    const articles = await getLatestNews(3);

    return (
        <section aria-labelledby="latest-news-title" className="mt-12">
            <SectionHeading id="latest-news-title" title="أحدث الأخبار" href={routes.news} />

            {articles.length === 0 ? (
                <EmptyState className="mt-4" title="لا توجد أخبار حالياً" />
            ) : (
                <Stagger className="mt-4 grid gap-4 md:grid-cols-3">
                    {articles.map((article) => (
                        <NewsCard key={article.id} article={article} />
                    ))}
                </Stagger>
            )}
        </section>
    );
}
