import Image from "next/image";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ImagePlaceholder } from "@/components/ui/image-placeholder";
import { formatShortDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { NewsView } from "@/types";

type NewsImageProps = {
    // Category is optional: the dashboard list passes bare articles and
    // gets the branded placeholder instead of category artwork.
    article: Pick<NewsView, "imageUrl" | "slug"> & { category?: NewsView["category"] };
    /** Sets the width and spacing, for example "w-full" or "mt-6 w-full". */
    className?: string;
    /** Real rendered width; cards are ~400px, the article page is wider. */
    sizes?: string;
};

// The article image, category artwork while there is no image yet, or the
// branded placeholder for a category with no artwork.
export function NewsImage({
    article,
    className = "w-full",
    sizes = "(min-width: 1024px) 400px, (min-width: 768px) 50vw, 100vw",
}: NewsImageProps) {
    if (!article.imageUrl) {
        // Site banners are for site sections only — never reused as a
        // news banner. Imported articles all carry a real image or their
        // own press-style banner; this placeholder is only for
        // dashboard/mock rows.
        return (
            <ImagePlaceholder
                kind="news"
                className={className}
                label={
                    article.category
                        ? `Egy Basketball · ${article.category.name}`
                        : "Egy Basketball"
                }
            />
        );
    }

    // Press banners share a few photographic bases; a stable per-article
    // crop position keeps neighbouring cards from looking identical.
    const cropSeed = [...article.slug].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
    const objectPosition = `${20 + (cropSeed % 61)}% ${30 + (cropSeed % 41)}%`;

    // Local images (the delivered package in public/images/) go through
    // next/image for resized copies; a remote URL entered in the dashboard
    // keeps a plain <img> because next/image needs its host configured.
    if (!article.imageUrl.startsWith("/")) {
        return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
                src={article.imageUrl}
                alt=""
                loading="lazy"
                style={{ objectPosition }}
                className={`aspect-video rounded-card object-cover ${className}`}
            />
        );
    }

    return (
        <span className={`relative block aspect-video overflow-hidden rounded-card ${className}`}>
            <Image
                src={article.imageUrl}
                alt=""
                fill
                sizes={sizes}
                style={{ objectPosition }}
                className="object-cover"
            />
        </span>
    );
}

type NewsCardProps = {
    article: NewsView;
    className?: string;
};

// A news summary. The whole card is ONE link to the article page.
// External articles also open our page first, where the source link is shown.
export function NewsCard({ article, className = "" }: NewsCardProps) {
    return (
        <Card
            as="article"
            variant="solid"
            className={`relative flex h-full flex-col gap-3 p-3 transition-colors hover:bg-navy-700 ${className}`}
        >
            <Link
                href={routes.article(article.slug)}
                className="absolute inset-0 z-10 rounded-card"
            >
                <span className="sr-only">{article.title}</span>
            </Link>

            <NewsImage article={article} />

            <div className="flex flex-col gap-2 px-1 pb-2">
                {/* Category name labelled as such (retry4/6258: the bare
                    chip was not recognised as the category on the card). */}
                <span
                    title={`التصنيف: ${article.category.name}`}
                    className="inline-flex w-fit max-w-full break-words rounded-chip bg-brand/15 px-2.5 py-0.5 text-sm font-bold text-brand"
                >
                    التصنيف: {article.category.name}
                </span>
                <h3 title={article.title} className="line-clamp-3 break-words font-bold leading-7">
                    {article.title}
                </h3>
                <p
                    title={article.excerpt}
                    className="line-clamp-2 break-words text-sm leading-6 text-ink-muted"
                >
                    {article.excerpt}
                </p>
                <p
                    title={article.sourceName ?? undefined}
                    className="line-clamp-2 break-words text-sm text-ink-muted"
                >
                    {formatShortDate(article.publishedAt)}
                    {article.sourceName ? ` · المصدر: ${article.sourceName}` : ""}
                </p>
            </div>
        </Card>
    );
}
