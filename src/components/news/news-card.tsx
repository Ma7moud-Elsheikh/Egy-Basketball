import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import arenaBanner from "@/assets/images/banner-arena.webp";
import courtBanner from "@/assets/images/banner-court.webp";
import hoopBanner from "@/assets/images/banner.webp";
import heroImage from "@/assets/images/hero.webp";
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
};

/**
 * Category artwork for articles with no image of their own: existing
 * project images (empty court / arena / hoop / ball — no people at all,
 * so never a photo of women or girls, and never a specific match photo
 * pretending to be this article). All four existing banners rotate per
 * category, picked deterministically by slug so the same hall image does
 * not repeat across a list (2026-12-23 review).
 * Unknown categories keep the branded placeholder with the category name.
 */
const categoryArtwork: Record<string, readonly StaticImageData[]> = {
    results: [courtBanner, arenaBanner, hoopBanner, heroImage],
    international: [arenaBanner, heroImage, courtBanner, hoopBanner],
    youth: [heroImage, courtBanner, arenaBanner, hoopBanner],
    "pros-abroad": [hoopBanner, heroImage, arenaBanner, courtBanner],
    general: [hoopBanner, arenaBanner, heroImage, courtBanner],
    // Mock dataset categories
    tournaments: [courtBanner, arenaBanner, hoopBanner, heroImage],
    venues: [arenaBanner, courtBanner, heroImage, hoopBanner],
    news: [hoopBanner, arenaBanner, courtBanner, heroImage],
};

function artworkFor(article: NewsImageProps["article"]): StaticImageData | null {
    if (!article.category) return null;
    const variants = categoryArtwork[article.category.slug];
    if (!variants) return null;
    let hash = 0;
    for (const char of article.slug) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return variants[hash % variants.length];
}

// The article image, category artwork while there is no image yet, or the
// branded placeholder for a category with no artwork.
export function NewsImage({ article, className = "w-full" }: NewsImageProps) {
    if (!article.imageUrl) {
        const artwork = artworkFor(article);
        if (!artwork) {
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
        return (
            <span className={`relative block aspect-video overflow-hidden rounded-card ${className}`}>
                <Image
                    src={artwork}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 800px, 100vw"
                    className="object-cover"
                />
                <span
                    aria-hidden="true"
                    className="absolute bottom-2 start-2 rounded-chip bg-navy-950/75 px-2 py-0.5 text-xs font-bold text-ink"
                >
                    {article.category?.name}
                </span>
            </span>
        );
    }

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
                sizes="(min-width: 1024px) 800px, 100vw"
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
            className={`relative flex flex-col gap-3 p-3 transition-colors hover:bg-navy-700 ${className}`}
        >
            <Link href={routes.article(article.slug)} className="absolute inset-0 z-10 rounded-card">
                <span className="sr-only">{article.title}</span>
            </Link>

            <NewsImage article={article} />

            <div className="flex flex-col gap-2 px-1 pb-2">
                <span className="inline-flex w-fit rounded-chip bg-brand/15 px-2.5 py-0.5 text-sm font-bold text-brand">
                    {article.category.name}
                </span>
                <h3 className="line-clamp-2 font-bold">{article.title}</h3>
                <p className="truncate text-sm text-ink-muted">
                    {formatShortDate(article.publishedAt)}
                    {article.sourceName ? ` · المصدر: ${article.sourceName}` : ""}
                </p>
            </div>
        </Card>
    );
}
