import { ImageIcon, NewspaperIcon, ShieldIcon } from "@/components/ui/icons";

type PlaceholderKind = "team" | "news" | "hero";

type ImagePlaceholderProps = {
    kind: PlaceholderKind;
    /** Set the size here, for example "size-12" for a team logo or "w-full" for a news image. */
    className?: string;
    /** Optional caption under the icon, e.g. the news category. */
    label?: string;
};

const shapes: Record<PlaceholderKind, string> = {
    team: "aspect-square rounded-full",
    news: "aspect-video rounded-card",
    hero: "aspect-video rounded-panel",
};

// Stands in for images that do not exist yet (team logos, news images, the hero image).
// It is purely decorative, so it is hidden from screen readers.
// Never use it for player photos: players have no photos on this site.
export function ImagePlaceholder({ kind, className = "", label }: ImagePlaceholderProps) {
    return (
        <div
            aria-hidden="true"
            className={`flex flex-col items-center justify-center gap-2 overflow-hidden border border-white/10 bg-[linear-gradient(135deg,#13294b,#0b1a33_55%,#3a2410)] text-brand/70 ${shapes[kind]} ${className}`}
        >
            {kind === "team" ? <ShieldIcon className="w-1/2" /> : null}
            {kind === "news" ? <NewspaperIcon className="w-12" /> : null}
            {kind === "hero" ? <ImageIcon className="w-16" /> : null}
            {label ? (
                <span className="px-3 text-center text-sm font-bold text-ink-soft">{label}</span>
            ) : null}
        </div>
    );
}
