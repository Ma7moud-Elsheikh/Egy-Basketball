import Image, { type StaticImageData } from "next/image";
import arenaBanner from "@/assets/images/banner-arena.webp";
import courtBanner from "@/assets/images/banner-court.webp";
import hoopBanner from "@/assets/images/banner.webp";
import heroImage from "@/assets/images/hero.webp";
import { generatedSectionImageByTitle } from "@/lib/data/generated-image-map";

/**
 * Existing project artwork for entities with no image of their own
 * (zones, services, venues, pages): empty court / arena / hoop / ball.
 * No people at all — never a photo of women or girls — and never a
 * specific club's crest, so nothing invents an identity. The variant is
 * picked deterministically from the entity seed so it is stable per
 * entity but not identical across a list.
 */
const ARTWORK: readonly StaticImageData[] = [courtBanner, arenaBanner, hoopBanner, heroImage];

export function artworkForSeed(seed: string): StaticImageData {
    let hash = 0;
    for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return ARTWORK[hash % ARTWORK.length];
}

export function EntityArtwork({
    seed,
    label,
    src,
    className = "h-32 w-full",
    sizes = "(min-width: 1024px) 640px, (min-width: 640px) 50vw, 100vw",
    imageClassName = "object-cover",
}: {
    seed: string;
    /** Optional caption chip, e.g. the zone or service name. */
    label?: string;
    /** The entity's own (real or generated) image; site banners are
     *  only a last resort for section artwork, never an entity image. */
    src?: string | null;
    className?: string;
    /** Real rendered width, so list thumbnails never download banner-size files. */
    sizes?: string;
    /** e.g. "object-cover object-right" to keep right-side artwork text in frame. */
    imageClassName?: string;
}) {
    const image = src ?? (label ? generatedSectionImageByTitle[label] : undefined);
    return (
        <span className={`relative block overflow-hidden rounded-card ${className}`}>
            <Image
                src={image ?? artworkForSeed(seed)}
                alt=""
                fill
                sizes={sizes}
                className={imageClassName}
            />
            {label ? (
                <span
                    aria-hidden="true"
                    className="absolute bottom-2 start-2 rounded-chip bg-navy-950/75 px-2 py-0.5 text-xs font-bold text-ink"
                >
                    {label}
                </span>
            ) : null}
        </span>
    );
}
