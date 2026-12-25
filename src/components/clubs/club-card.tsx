import { TeamLogo } from "@/components/ui/team-logo";
import { formatNumber } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { ClubView } from "@/types";
import Link from "next/link";

/** "فريق واحد" / "فريقان" / "5 فرق" / "12 فريقًا" — Arabic plural for a team count. */
export function teamsCountLabel(count: number): string {
    if (count === 0) return "لا توجد فرق مرتبطة بعد";
    if (count === 1) return "فريق واحد";
    if (count === 2) return "فريقان";
    if (count <= 10) return `${formatNumber(count)} فرق`;
    if (count < 100) return `${formatNumber(count)} فريقًا`;
    return `${formatNumber(count)} فريق`;
}

/** "المدينة · المنطقة" from whatever location data exists, without repeating a name. */
export function clubLocationLabel(
    club: Pick<ClubView, "city" | "governorate" | "regionLabel">,
): string | null {
    const parts = [club.city, club.regionLabel, club.governorate?.name].filter(
        (part, index, all): part is string =>
            Boolean(part) &&
            all.indexOf(part) === index &&
            // "الدقهلية ودمياط" already contains "الدقهلية": show the fuller label only.
            !all.some((other) => other !== part && other?.includes(part as string)),
    );
    return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Teams line of a club card. When no team record is linked yet but the
 * source card printed a count, that count is shown as source data — it is
 * also what tells same-named club records apart without merging them.
 */
export function clubTeamsLabel(club: Pick<ClubView, "teams" | "declaredTeamCount">): string {
    if (club.teams.length > 0) return teamsCountLabel(club.teams.length);
    if (club.declaredTeamCount !== null && club.declaredTeamCount > 0) {
        return `${teamsCountLabel(club.declaredTeamCount)} في المصدر — لم تُربط بعد`;
    }
    return teamsCountLabel(0);
}

// A club entry that links to the club page.
export function ClubCard({ club }: { club: ClubView }) {
    const location = clubLocationLabel(club);

    return (
        <Link
            href={routes.club(club.slug)}
            className="surface-solid rounded-card flex min-h-16 items-center gap-4 p-4 transition-colors hover:bg-navy-700"
        >
            <TeamLogo team={club} className="size-12" />
            <span className="min-w-0">
                <span className="block wrap-break-word font-bold leading-snug">{club.name}</span>
                {club.nameEn ? (
                    <span
                        dir="ltr"
                        className="block wrap-break-word text-right text-xs leading-snug text-ink-muted"
                    >
                        {club.nameEn}
                    </span>
                ) : null}
                {location ? (
                    <span className="block wrap-break-word text-sm leading-snug text-ink-muted">
                        {location}
                    </span>
                ) : null}
                <span className="block wrap-break-word text-sm leading-snug text-ink-muted">
                    {clubTeamsLabel(club)}
                </span>
            </span>
        </Link>
    );
}
