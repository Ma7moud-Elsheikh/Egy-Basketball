import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonClasses } from "@/components/ui/button";
import { ShareLinkButton } from "@/components/share/share-link-button";
import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { Skeleton } from "@/components/ui/states";
import { getArticleBySlug, getLatestNews, getNews } from "@/lib/data";
import { formatFullDate } from "@/lib/format";
import { buildHref, getSafeExternalUrl } from "@/lib/url";
import { routes } from "@/lib/routes";
import { NewsCard, NewsImage } from "./news-card";

// Content of the article page. It reads the route params, so the page wraps it in <Suspense>.
//
// The body is plain text, never HTML, so content from the backend cannot inject markup.
// Paragraphs are separated by a blank line.
export async function ArticleContent({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;

    const article = await getArticleBySlug(slug);
    if (!article) notFound();

    // Only real web links are used: a bad link from the backend is ignored
    const sourceUrl = getSafeExternalUrl(article.sourceUrl);
    const paragraphs = article.body
        ? article.body
              .split(/\n{2,}/)
              .map((paragraph) => paragraph.trim())
              .filter(Boolean)
        : [];

    // Related news from the same category first, then the latest overall.
    const sameCategory = (
        await getNews({ categoryId: article.categoryId }, { limit: 4 })
    ).items.filter((item) => item.id !== article.id);
    const related =
        sameCategory.length >= 3
            ? sameCategory.slice(0, 3)
            : [
                  ...sameCategory,
                  ...(await getLatestNews(4)).filter(
                      (item) =>
                          item.id !== article.id &&
                          !sameCategory.some((relatedItem) => relatedItem.id === item.id),
                  ),
              ].slice(0, 3);

    // Competition/club/team the article is linked to in the data
    // (NewsView already resolves them; retry4/6258: the links were
    // never rendered on the article page). Only real links with a
    // recorded name are shown — nothing is invented here.
    const linkedEntities = [
        article.competition
            ? {
                  kind: "البطولة",
                  name: article.competition.name,
                  href: routes.competition(article.competition.slug),
              }
            : null,
        article.club
            ? { kind: "النادي", name: article.club.name, href: routes.club(article.club.slug) }
            : null,
        article.team
            ? { kind: "الفريق", name: article.team.name, href: routes.team(article.team.slug) }
            : null,
    ].filter(
        (entity): entity is { kind: string; name: string; href: string } =>
            entity !== null && entity.name.trim().length > 0,
    );

    return (
        <>
            <article>
                <header>
                    <Link
                        href={buildHref(routes.news, { category: article.category.slug })}
                        className="inline-flex rounded-chip bg-brand/15 px-3 py-1 text-sm font-bold text-brand transition-colors hover:bg-brand/25"
                    >
                        التصنيف: {article.category.name}
                    </Link>
                    <h1 className="font-display mt-4 text-3xl leading-tight sm:text-5xl">
                        {article.title}
                    </h1>
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                        <p className="text-sm text-ink-muted">
                            <time dateTime={article.publishedAt}>
                                {formatFullDate(article.publishedAt)}
                            </time>
                            {article.sourceName ? ` · المصدر: ${article.sourceName}` : ""}
                        </p>
                        <ShareLinkButton shareText={`${article.title} — Egy Basketball`} />
                    </div>
                </header>

                <NewsImage
                    article={article}
                    className="mt-6 w-full"
                    sizes="(min-width: 1024px) 800px, 100vw"
                />

                {/* The excerpt is the introduction; the full summary heading
                    belongs to the body paragraphs below it, not to the
                    excerpt (phase 4: the heading used to sit over the
                    excerpt while the body had no heading at all). Without
                    a body the excerpt is the whole piece: «مختصر الخبر». */}
                <section aria-labelledby="article-summary-title" className="mt-6">
                    <h2 id="article-summary-title" className="font-display text-xl">
                        {paragraphs.length > 0 ? "ملخص الخبر" : "مختصر الخبر"}
                    </h2>
                    <p className="mt-2 border-s-4 border-brand ps-4 text-lg leading-8">
                        {article.excerpt}
                    </p>
                </section>

                {paragraphs.length > 0 ? (
                    <section aria-labelledby="article-body-title" className="mt-8">
                        <h2 id="article-body-title" className="font-display text-xl">
                            تلخيص الخبر الكامل
                        </h2>
                        <div className="mt-3 flex flex-col gap-4 leading-8 text-ink-muted">
                            {paragraphs.map((paragraph, index) => (
                                // Single line breaks inside a paragraph are kept
                                <p key={index} className="whitespace-pre-line">
                                    {paragraph}
                                </p>
                            ))}
                        </div>
                    </section>
                ) : null}

                {linkedEntities.length > 0 ? (
                    <section aria-labelledby="article-linked-title" className="mt-8">
                        <h2 id="article-linked-title" className="font-display text-xl">
                            روابط مرتبطة بالخبر
                        </h2>
                        <ul className="mt-3 flex flex-wrap gap-2">
                            {linkedEntities.map((entity) => (
                                <li key={entity.href}>
                                    <Link
                                        href={entity.href}
                                        title={`${entity.kind}: ${entity.name}`}
                                        className="inline-flex min-h-11 max-w-full items-center break-words rounded-chip bg-brand/15 px-3 py-1 text-sm font-bold text-brand transition-colors hover:bg-brand/25"
                                    >
                                        {entity.kind}: {entity.name}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                ) : null}

                {sourceUrl ? (
                    <Card variant="solid" className="mt-8 flex flex-col gap-4 p-5">
                        <p className="text-ink-muted">
                            {paragraphs.length === 0
                                ? "هذا مختصر الخبر كما نشره المصدر. لقراءة النص الكامل بتفاصيله، تفضل بزيارة المصدر الأصلي:"
                                : "هذا تلخيص كامل للخبر، وللنص الأصلي بتفاصيله تفضل بزيارة المصدر:"}
                            {article.sourceName ? (
                                <span className="mt-1 block text-sm">
                                    المصدر: {article.sourceName}
                                </span>
                            ) : null}
                        </p>
                        <div>
                            <a
                                href={sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={buttonClasses("primary")}
                            >
                                قراءة الخبر كاملاً في المصدر الأصلي
                                <span className="sr-only"> (يفتح في تبويب جديد)</span>
                            </a>
                        </div>
                    </Card>
                ) : null}
            </article>

            {related.length > 0 ? (
                <section aria-labelledby="related-news-title" className="mt-14">
                    <SectionHeading id="related-news-title" title="أخبار أخرى" href={routes.news} />
                    <div className="mt-4 grid gap-4 md:grid-cols-3">
                        {related.map((item) => (
                            <NewsCard key={item.id} article={item} />
                        ))}
                    </div>
                </section>
            ) : null}
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function ArticleSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="mt-4 h-12 w-full" />
            <Skeleton className="mt-4 h-5 w-1/3" />
            <Skeleton className="mt-6 aspect-video w-full rounded-card" />
            <Skeleton className="mt-6 h-6 w-full" />
            <Skeleton className="mt-3 h-6 w-4/5" />
        </div>
    );
}
