import { NewsCard } from "@/components/news/news-card";
import { SectionHeading } from "@/components/ui/section-heading";
import { getNews } from "@/lib/data";
import type { ID } from "@/types";

const LIMIT = 3;

// News linked to this club. Hidden entirely when there is none.
export async function ClubNews({ clubId }: { clubId: ID }) {
    const news = await getNews({ clubId }, { limit: LIMIT });

    if (news.items.length === 0) return null;

    return (
        <section aria-labelledby="club-news-title">
            <SectionHeading id="club-news-title" title="أخبار النادي" />
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {news.items.map((article) => (
                    <NewsCard key={article.id} article={article} />
                ))}
            </div>
        </section>
    );
}
