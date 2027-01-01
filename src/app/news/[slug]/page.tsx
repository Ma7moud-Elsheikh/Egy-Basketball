import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArticleContent, ArticleSkeleton } from "@/components/news/article-content";
import { ArticleStructuredData } from "@/components/seo/page-structured-data";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { getArticleBySlug, getLatestNews } from "@/lib/data";
import { routes } from "@/lib/routes";
import { buildMetadata, notFoundMetadata } from "@/lib/seo";

// Only the latest articles are prerendered; older ones render on demand
// (dynamicParams stays at its default, true).
export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
    const articles = await getLatestNews(30);
    return articles.map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({
    params,
}: {
    params: Promise<{ slug: string }>;
}): Promise<Metadata> {
    const { slug } = await params;

    const article = await getArticleBySlug(slug);
    if (!article) return notFoundMetadata();

    return buildMetadata({
        title: article.title,
        description: article.excerpt,
        path: routes.article(article.slug),
        publishedTime: article.publishedAt,
        image: article.imageUrl,
    });
}

// The route params are passed down as a promise and read inside <Suspense>,
// so the back link below can be prerendered while the article streams in.
export default function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
    return (
        <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
            <Link
                href={routes.news}
                className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-brand"
            >
                {/* The "forward" arrow turned around points back in a right-to-left layout */}
                <ArrowLeftIcon className="size-4 rotate-180" />
                العودة إلى الأخبار
            </Link>

            <Suspense fallback={<ArticleSkeleton />}>
                <ArticleContent params={params} />
            </Suspense>

            <Suspense fallback={null}>
                <ArticleStructuredData params={params} />
            </Suspense>
        </main>
    );
}
