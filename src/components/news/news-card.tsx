import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ImagePlaceholder } from "@/components/ui/image-placeholder";
import { formatShortDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { NewsView } from "@/types";

type NewsImageProps = {
    article: Pick<NewsView, "imageUrl">;
    /** Sets the width and spacing, for example "w-full" or "mt-6 w-full". */
    className?: string;
};

// The article image, or a placeholder while there is no image yet.
export function NewsImage({ article, className = "w-full" }: NewsImageProps) {
    if (!article.imageUrl) {
        return <ImagePlaceholder kind="news" className={className} />;
    }

    return (
        // A plain <img> is used because next/image needs the remote hosts to be configured,
        // and where news images are hosted is a backend decision. Switch to next/image then.
        // eslint-disable-next-line @next/next/no-img-element
        <img
            src={article.imageUrl}
            alt=""
            loading="lazy"
            className={`aspect-video rounded-card object-cover ${className}`}
        />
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
