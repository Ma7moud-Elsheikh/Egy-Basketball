import Image, { type StaticImageData } from "next/image";
import arenaBanner from "@/assets/images/banner-arena.webp";
import courtBanner from "@/assets/images/banner-court.webp";
import hoopBanner from "@/assets/images/banner.webp";
import heroImage from "@/assets/images/hero.webp";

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
    className = "h-32 w-full",
}: {
    seed: string;
    /** Optional caption chip, e.g. the zone or service name. */
    label?: string;
    className?: string;
}) {
    return (
        <span className={`relative block overflow-hidden rounded-card ${className}`}>
            <Image
                src={artworkForSeed(seed)}
                alt=""
                fill
                sizes="(min-width: 1024px) 640px, 100vw"
                className="object-cover"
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
