import { SectionHeading } from "@/components/ui/section-heading";
import { StatGrid, type Stat } from "@/components/ui/stat-grid";
import { getVenueMatchSummary } from "@/lib/data";
import type { ID } from "@/types";

// Numbers about the matches played at a venue. Hidden when the venue has no
// matches. Same getVenueMatchSummary query as the tabs below, uncapped, so
// «القادمة» here is exactly the «القادمة» tab's total (batch 6). The
// postponed/cancelled count is a subset of the upcoming ones.
export async function VenueStats({ venueId }: { venueId: ID }) {
    const { counts } = await getVenueMatchSummary(venueId);
    if (counts.total === 0) return null;

    const stats: Stat[] = [
        { label: "إجمالي المباريات", value: counts.total },
        { label: "القادمة", value: counts.upcoming },
        { label: "النتائج", value: counts.results },
        { label: "منها مؤجلة أو ملغاة", value: counts.disrupted },
        ...(counts.awaiting > 0
            ? [{ label: "بانتظار النتيجة", value: counts.awaiting }]
            : []),
    ];

    return (
        <section aria-labelledby="venue-stats-title" className="mt-12">
            <SectionHeading id="venue-stats-title" title="إحصائيات الملعب" />
            <StatGrid stats={stats} className="mt-4" />
            {counts.awaiting > 0 ? (
                <p className="mt-3 text-sm text-ink-soft">
                    «بانتظار النتيجة» مباريات ميعادها عدى ولسه ما اتسجلتش نتيجتها في
                    البيانات، فهي مش محسوبة لا قادمة ولا نتائج. الإجمالي = القادمة +
                    النتائج + بانتظار النتيجة.
                </p>
            ) : null}
        </section>
    );
}
