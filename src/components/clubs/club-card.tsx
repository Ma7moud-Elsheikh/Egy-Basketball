import Link from "next/link";
import { TeamLogo } from "@/components/ui/team-logo";
import { formatNumber } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { ClubView } from "@/types";

/** "فريق واحد" / "فريقان" / "5 فرق" / "12 فريقًا" — Arabic plural for a team count. */
export function teamsCountLabel(count: number): string {
    if (count === 0) return "لا توجد فرق مرتبطة بعد";
    if (count === 1) return "فريق واحد";
    if (count === 2) return "فريقان";
    if (count <= 10) return `${formatNumber(count)} فرق`;
    if (count < 100) return `${formatNumber(count)} فريقًا`;
    return `${formatNumber(count)} فريق`;
}

/** "المدينة · المحافظة" from whatever location data exists, without repeating a name. */
export function clubLocationLabel(club: Pick<ClubView, "city" | "governorate">): string | null {
    const parts = [club.city, club.governorate?.name].filter(
        (part, index, all): part is string => Boolean(part) && all.indexOf(part) === index,
    );
    return parts.length > 0 ? parts.join(" · ") : null;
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
                <span className="block truncate font-bold">{club.name}</span>
                {location ? (
                    <span className="block truncate text-sm text-ink-muted">{location}</span>
                ) : null}
                <span className="block truncate text-sm text-ink-muted">
                    {teamsCountLabel(club.teams.length)}
                </span>
            </span>
        </Link>
    );
}
