import { TeamLogoImage } from "./team-logo-image";

type TeamLogoProps = {
    team: { logoUrl?: string | null; name?: string };
    /** Sets the size, for example "size-12". */
    className?: string;
};

/** First letters of the first two meaningful words, e.g. "الأهلي" -> "أ". */
export function teamInitials(name: string): string {
    const words = name
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .filter((word) => word.length > 1 && word !== "نادي" && word !== "فريق");
    const letters = (words.length > 0 ? words : name.split(/\s+/))
        .slice(0, 2)
        .map((word) => [...word.replace(/^ال/, "")][0] ?? [...word][0])
        .filter(Boolean);
    return letters.join("") || "؟";
}

/** Stable hue per name so each club keeps its own colour everywhere. */
export function teamHue(name: string): number {
    let hash = 0;
    for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) % 360;
    return hash;
}

// Shows the team logo, or a branded initials badge while there is no logo yet.
// The badge is decorative (aria-hidden) because the team name is always
// written next to it. It never pretends to be the club's real crest.
export function TeamLogo({ team, className = "size-12" }: TeamLogoProps) {
    if (!team.logoUrl) {
        const name = team.name ?? "";
        const hue = teamHue(name);
        return (
            <span
                aria-hidden="true"
                className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 font-bold text-white ${className}`}
                style={{
                    background: `linear-gradient(135deg, hsl(${hue} 55% 32%), hsl(${(hue + 40) % 360} 60% 20%))`,
                    fontSize: "clamp(0.65rem, 38%, 1.6rem)",
                }}
            >
                {teamInitials(name)}
            </span>
        );
    }

    return (
        <TeamLogoImage
            src={team.logoUrl}
            className={className}
            initials={teamInitials(team.name ?? "")}
            hue={teamHue(team.name ?? "")}
        />
    );
}
