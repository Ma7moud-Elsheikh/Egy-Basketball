import type { Competition } from "@/types";

// Cinematic premium banners (2026-12-25): one distinct generated banner per
// community service, per zone (governorate) and per competition category.
// Every image is an empty court/scene — no people at all (never women or
// girls) and no text inside the image. Files live in public/images/.

/** Home featured-tournament banner: pyramids + arena at sunset. */
export const featuredTournamentBanner = "/images/banners/featured-tournament-pyramids.webp";

/** Zone banner by governorate name (data names; mock Cairo/Giza included). */
export const zoneBannerByGovernorateName: Readonly<Record<string, string>> = {
    القاهرة: "/images/zones/cairo.webp",
    الإسكندرية: "/images/zones/alexandria.webp",
    الجيزة: "/images/zones/giza.webp",
    الشرقية: "/images/zones/sharqia.webp",
    الغربية: "/images/zones/gharbia.webp",
    أسيوط: "/images/zones/assiut.webp",
    قنا: "/images/zones/qena.webp",
    الدقهلية: "/images/zones/dakahlia.webp",
    الإسماعيلية: "/images/zones/ismailia.webp",
    البحيرة: "/images/zones/beheira.webp",
    بورسعيد: "/images/zones/port-said.webp",
};

type BannerInput = Pick<Competition, "name" | "scope" | "ageGroup">;

/**
 * Competition detail-page header banner, by category so pages do not all
 * repeat one image: cups get the trophy, senior leagues the hoop close-up,
 * youth championships the academy hall, and regional / international / 3x3
 * the Nile street court. Gender never changes the image (no people shown).
 */
export function competitionDetailBanner(competition: BannerInput): string {
    const { name, scope, ageGroup } = competition;

    if (scope === "regional" || scope === "international" || /3\s*[x×]\s*3/.test(name)) {
        return "/images/banners/competition-regional-3x3.webp";
    }
    if (ageGroup) {
        return "/images/banners/competition-youth.webp";
    }
    if (name.includes("كأس")) {
        return "/images/banners/competition-cup.webp";
    }
    return "/images/banners/competition-league.webp";
}
