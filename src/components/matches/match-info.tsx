import Link from "next/link";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatFullDate, formatMatchTime } from "@/lib/format";
import { routes } from "@/lib/routes";
import { getSafeExternalUrl } from "@/lib/url";
import type { MatchView } from "@/types";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-white/10 px-5 py-3 first:border-t-0">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="font-medium">{children}</dd>
        </div>
    );
}

// "Summary" tab: the basic facts of the match.
export function MatchInfo({ match }: { match: MatchView }) {
    // Source URLs come from imported/dashboard data: only http(s)
    // links render, never javascript:/data: hrefs (Stage 3).
    const sourceUrl = getSafeExternalUrl(match.sourceUrl);
    return (
        <Card variant="solid">
            <dl>
                <Row label="البطولة">
                    <Link
                        href={routes.competition(match.competition.slug)}
                        className="underline-offset-4 hover:text-brand hover:underline"
                    >
                        {match.competition.name}
                    </Link>
                </Row>
                <Row label="الموسم">
                    <span dir="ltr">{match.season.label}</span>
                </Row>
                <Row label="المرحلة">{match.stage.name}</Row>
                <Row label="المجموعة">{match.group.name}</Row>
                {match.round !== null ? <Row label="الجولة">{match.round}</Row> : null}
                <Row label="التاريخ">{formatFullDate(match.startsAt)}</Row>
                <Row label="الوقت">
                    {match.startsAtIsDateOnly ? "يُعلن لاحقًا" : formatMatchTime(match.startsAt)}
                </Row>
                <Row label="الملعب">
                    {match.venue ? (
                        <Link
                            href={routes.venue(match.venue.slug)}
                            className="underline-offset-4 hover:text-brand hover:underline"
                        >
                            {match.venue.name}
                        </Link>
                    ) : (
                        (match.venueName ?? "يُعلن لاحقًا")
                    )}
                </Row>
                {sourceUrl ? (
                    <Row label="المصدر">
                        <a
                            href={sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline-offset-4 hover:text-brand hover:underline"
                        >
                            {match.sourceName ?? "المصدر الأصلي"}
                            <span className="sr-only"> (يفتح في تبويب جديد)</span>
                        </a>
                    </Row>
                ) : null}
                <Row label="الحالة">
                    <StatusBadge status={match.status} awaitingResult={match.awaitingResult} />
                </Row>
            </dl>
        </Card>
    );
}
