import { MatchListPanel } from "@/components/matches/match-list-panel";
import { buildMatchesHref } from "@/components/matches/matches-tabs";
import { SectionHeading } from "@/components/ui/section-heading";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { getMatches } from "@/lib/data";
import { getCairoDateKey, getNow } from "@/lib/time";
import type { ID } from "@/types";

const LIMIT = 6;

// Upcoming matches and results played at one venue, in two tabs.
export async function VenueMatches({ venueId }: { venueId: ID }) {
    const today = getCairoDateKey(await getNow());

    const [upcoming, results] = await Promise.all([
        getMatches(
            {
                venueId,
                from: today,
                // A live match is today, so it appears first. Postponed and cancelled ones stay visible too.
                status: ["scheduled", "live", "postponed", "cancelled"],
            },
            { limit: LIMIT },
        ),
        getMatches({ venueId, status: ["finished", "forfeit", "awarded", "appeal_pending"], order: "desc" }, { limit: LIMIT }),
    ]);

    const tabs: TabItem[] = [
        {
            id: "upcoming",
            label: "القادمة",
            content: (
                <MatchListPanel
                    matches={upcoming.items}
                    emptyTitle="لا توجد مباريات قادمة في هذا الملعب"
                    viewAllHref={buildMatchesHref({ tab: "upcoming", venue: venueId })}
                />
            ),
        },
        {
            id: "results",
            label: "النتائج",
            content: (
                <MatchListPanel
                    matches={results.items}
                    emptyTitle="لا توجد نتائج بعد"
                    viewAllHref={buildMatchesHref({ tab: "results", venue: venueId })}
                />
            ),
        },
    ];

    return (
        <section aria-labelledby="venue-matches-title">
            <SectionHeading id="venue-matches-title" title="المباريات في هذا الملعب" />
            <Tabs className="mt-4" tabs={tabs} label="مباريات الملعب" />
        </section>
    );
}
