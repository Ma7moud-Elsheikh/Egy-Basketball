import { SectionHeading } from "@/components/ui/section-heading";
import { StatGrid, type Stat } from "@/components/ui/stat-grid";
import { getMatches } from "@/lib/data";
import type { ID } from "@/types";

// Numbers about the matches played at a venue. Hidden when the venue has no matches.
// Only the first 100 matches are counted (the data layer's page limit), which is plenty for now.
export async function VenueStats({ venueId }: { venueId: ID }) {
    const { items } = await getMatches({ venueId }, { limit: 100 });
    if (items.length === 0) return null;

    const upcoming = items.filter((m) => m.status === "scheduled" || m.status === "live").length;
    const finished = items.filter((m) => m.status === "finished").length;
    const disrupted = items.filter((m) => m.status === "postponed" || m.status === "cancelled").length;

    const stats: Stat[] = [
        { label: "إجمالي المباريات", value: items.length },
        { label: "القادمة", value: upcoming },
        { label: "المنتهية", value: finished },
        { label: "المؤجلة أو الملغاة", value: disrupted },
    ];

    return (
        <section aria-labelledby="venue-stats-title" className="mt-12">
            <SectionHeading id="venue-stats-title" title="إحصائيات الملعب" />
            <StatGrid stats={stats} className="mt-4" />
        </section>
    );
}
