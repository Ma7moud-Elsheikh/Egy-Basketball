import { Button } from "@/components/ui/button";
import { routes } from "@/lib/routes";
import { getPublicStatsPages } from "@/lib/server/content";

// Client-requested entry point to the U14 Cairo finals player
// statistics, right before the fan poll. The button targets the U14
// page only while that page actually exists in the published stats
// pages; when it is missing (empty stats tables, deleted or
// unpublished) it falls back to the statistics centre — the same
// destination as the nav — so the home page never links to a 404.
export async function U14StatsSection() {
    const pages = await getPublicStatsPages();
    const u14Exists = pages.some((page) => page.slug === "u14-cairo-finals");
    return (
        <section
            aria-label="إحصائيات نهائيات تحت 14"
            className="mt-12 flex flex-col items-start gap-4 rounded-panel border border-brand/40 bg-[linear-gradient(160deg,rgba(242,106,27,0.16),rgba(255,255,255,0.03))] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8"
        >
            <div>
                <h2 className="font-display text-2xl sm:text-3xl">
                    إحصائيات نهائيات منطقة القاهرة — ناشئين تحت 14
                </h2>
                <p className="mt-2 text-ink-muted">
                    أرقام اللاعبين وكفاءتهم في الشمس والأهلي والمصرية
                    للاتصالات وبتروجيت، من كشف لجنة الإحصاء الرسمي.
                </p>
            </div>
            <Button
                href={u14Exists ? routes.u14CairoFinalsStats : routes.stats}
                size="lg"
                className="shrink-0"
            >
                عرض الإحصائيات
            </Button>
        </section>
    );
}
