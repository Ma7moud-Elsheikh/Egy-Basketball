import { ImagePlaceholder } from "@/components/ui/image-placeholder";
import type { Team } from "@/types";

type TeamLogoProps = {
    team: Pick<Team, "logoUrl">;
    /** Sets the size, for example "size-12". */
    className?: string;
};

// Shows the team logo, or a placeholder icon while there is no logo yet.
// The image is decorative (alt is empty) because the team name is always written next to it.
export function TeamLogo({ team, className = "size-12" }: TeamLogoProps) {
    if (!team.logoUrl) {
        return <ImagePlaceholder kind="team" className={`shrink-0 ${className}`} />;
    }

    return (
        // A plain <img> is used because next/image needs the remote hosts to be configured,
        // and where logos are hosted is a backend decision. Switch to next/image then.
        // eslint-disable-next-line @next/next/no-img-element
        <img
            src={team.logoUrl}
            alt=""
            loading="lazy"
            className={`shrink-0 rounded-full bg-navy-700 object-cover ${className}`}
        />
    );
}
