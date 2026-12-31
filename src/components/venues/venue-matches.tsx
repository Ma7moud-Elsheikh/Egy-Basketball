import { MatchListPanel } from "@/components/matches/match-list-panel";
import { buildMatchesHref } from "@/components/matches/matches-tabs";
import { SectionHeading } from "@/components/ui/section-heading";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { getVenueMatchSummary } from "@/lib/data";
import type { ID } from "@/types";

const LIMIT = 6;

// Upcoming matches and results played at one venue, in two tabs. Both tabs
// and the venue counter read the same getVenueMatchSummary query, so the
// «القادمة» count above always equals this tab's total (batch 6).
export async function VenueMatches({ venueId }: { venueId: ID }) {
    const summary = await getVenueMatchSummary(venueId);

    const tabs: TabItem[] = [
        {
            id: "upcoming",
            label: "القادمة",
            content: (
                <MatchListPanel
                    matches={summary.upcoming.slice(0, LIMIT)}
                    emptyTitle="لا توجد مباريات قادمة في هذا الملعب"
                    viewAllHref={buildMatchesHref({ tab: "upcoming", venue: venueId })}
                />
            ),
        },
        ...(summary.awaiting.length > 0
            ? [
                  {
                      id: "awaiting",
                      label: `بانتظار النتيجة (${summary.awaiting.length})`,
                      content: (
                          <MatchListPanel
                              matches={summary.awaiting.slice(0, LIMIT)}
                              emptyTitle="لا توجد مباريات بانتظار النتيجة"
                          />
                      ),
                  },
              ]
            : []),
        {
            id: "results",
            label: "النتائج",
            content: (
                <MatchListPanel
                    matches={summary.results.slice(0, LIMIT)}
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
