import { FanPoll } from "@/components/poll/fan-poll";
import { getFeaturedPollMatch } from "@/lib/data";
import { formatFullDate, formatMatchTime } from "@/lib/format";

/**
 * Fan poll on the featured upcoming match (soonest senior
 * national/international game with a real start time). Hidden when no
 * match is scheduled ahead. Local demo until the Phase 4 backend.
 */
export async function PollSection() {
    const match = await getFeaturedPollMatch();
    if (!match) return null;

    return (
        <section aria-label="تصويت الجمهور" className="mt-12">
            <FanPoll
                match={{
                    id: match.id,
                    status: match.status,
                    startsAt: match.startsAt,
                    startsAtIsDateOnly: match.startsAtIsDateOnly,
                    competitionName: match.competition.name,
                    dateLabel: formatFullDate(match.startsAt),
                    timeLabel: match.startsAtIsDateOnly
                        ? null
                        : formatMatchTime(match.startsAt),
                    homeTeam: match.homeTeam,
                    awayTeam: match.awayTeam,
                }}
            />
        </section>
    );
}
