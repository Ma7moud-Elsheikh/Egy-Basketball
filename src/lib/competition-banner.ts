import type { Competition } from "@/types";

// Category banners from the delivered image package (public/images/other/):
// one banner per competition type/category, shown where that category is
// displayed (the competition page header and the home featured banner).
// The category is read from the competition's own name/scope/age group;
// a competition whose category has no banner in the package returns null
// and keeps the generic court banner. Senior دوري المرتبط, the Africa 3x3
// cups and the universities league have no category banner, and neither
// do youth editions of كأس مصر / دوري السوبر (their banners are senior).

type BannerInput = Pick<Competition, "name" | "gender" | "scope" | "ageGroup">;

export function competitionCategoryBanner(competition: BannerInput): string | null {
    const { name, gender, scope, ageGroup } = competition;
    const senior = gender === "female" ? "women" : "men";
    const youth = gender === "female" ? "girls" : "boys";

    if (name.includes("بطولة إفريقيا للأندية") && gender === "female") {
        return "/images/other/africa-clubs-women-banner.png";
    }
    if (name.includes("كأس السوبر")) {
        return `/images/other/super-cup-${senior}-banner.png`;
    }
    if (!ageGroup && name.includes("كأس مصر")) {
        return `/images/other/egypt-cup-${senior}-banner.png`;
    }
    if (!ageGroup && name.includes("دوري السوبر")) {
        return `/images/other/super-league-${senior}-banner.png`;
    }
    if (!ageGroup && (name.includes("الممتاز ب") || name.includes("الممتاز (ب)"))) {
        return `/images/other/premier-b-${senior}-banner.png`;
    }
    if (name.includes("المرتبط")) {
        return ageGroup ? `/images/other/linked-league-${youth}-banner.png` : null;
    }
    if (scope === "regional") {
        // Mixed boys-and-girls festivals belong to neither youth banner.
        if (name.includes("أولاد وبنات")) return null;
        return ageGroup
            ? `/images/other/regional-youth-${youth}-banner.png`
            : `/images/other/regional-senior-${senior}-banner.png`;
    }
    if (!ageGroup && name.includes("الدرجة الأولى")) {
        return `/images/other/first-division-${senior}-banner.png`;
    }
    return null;
}
