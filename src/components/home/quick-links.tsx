import Link from "next/link";
import type { ComponentType } from "react";
import { Stagger } from "@/components/motion/stagger";
import {
    CalendarIcon,
    NewspaperIcon,
    PinIcon,
    TrophyIcon,
    UserIcon,
    UsersIcon,
    WhistleIcon,
} from "@/components/ui/icons";
import { getDataAvailability } from "@/lib/data";
import { routes } from "@/lib/routes";

type QuickLink = {
    label: string;
    description: string;
    href: string;
    Icon: ComponentType<{ className?: string }>;
    /** Icon color. Class names are written out in full so Tailwind can detect them. */
    iconClass: string;
};

const quickLinks: readonly QuickLink[] = [
    {
        label: "المباريات",
        description: "الجداول والنتائج",
        href: routes.matches,
        Icon: CalendarIcon,
        iconClass: "text-red-400",
    },
    {
        label: "البطولات",
        description: "جميع البطولات",
        href: routes.competitions,
        Icon: TrophyIcon,
        iconClass: "text-amber-400",
    },
    {
        label: "الفرق",
        description: "كل الأندية والفرق",
        href: routes.teams,
        Icon: UsersIcon,
        iconClass: "text-blue-400",
    },
    {
        label: "اللاعبون",
        description: "الأسماء والمراكز",
        href: routes.players,
        Icon: UserIcon,
        iconClass: "text-emerald-400",
    },
    {
        label: "المدربون",
        description: "الأجهزة الفنية",
        href: routes.coaches,
        Icon: WhistleIcon,
        iconClass: "text-sky-400",
    },
    {
        label: "الملاعب",
        description: "المواقع والخرائط",
        href: routes.venues,
        Icon: PinIcon,
        iconClass: "text-rose-400",
    },
    {
        label: "الأخبار",
        description: "آخر التغطيات",
        href: routes.news,
        Icon: NewspaperIcon,
        iconClass: "text-orange-400",
    },
];

// Shortcuts to the main sections. They sit inside the hero, over the
// background image. Sections with no data in the selected dataset (players,
// coaches, venues in the imported data) are hidden; the news shortcut takes
// their place so the hero never links to an empty page.
export async function QuickLinks({ className = "" }: { className?: string }) {
    const availability = await getDataAvailability();
    const links = quickLinks.filter((link) => {
        if (link.href === routes.players) return availability.hasPlayers;
        if (link.href === routes.coaches) return availability.hasCoaches;
        if (link.href === routes.venues) return availability.hasVenues;
        // News joins the hero only when a data section is missing, keeping
        // the approved six-card layout when everything is available.
        if (link.href === routes.news) {
            return !(availability.hasPlayers && availability.hasCoaches && availability.hasVenues);
        }
        return true;
    });
    const gridClass =
        links.length <= 4
            ? "grid grid-cols-2 gap-3 sm:grid-cols-4"
            : "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6";

    return (
        <nav aria-label="وصول سريع" className={className}>
            <Stagger as="ul" className={gridClass}>
                {links.map(({ label, description, href, Icon, iconClass }) => (
                    <li key={href}>
                        <Link
                            href={href}
                            className="glass rounded-card flex h-full flex-col items-center gap-1.5 p-3 text-center transition-colors hover:bg-white/15 lg:p-4"
                        >
                            <Icon className={`size-7 lg:size-8 ${iconClass}`} />
                            <span className="text-sm font-bold lg:text-base">{label}</span>
                            <span className="text-xs text-ink-soft lg:text-sm">{description}</span>
                        </Link>
                    </li>
                ))}
            </Stagger>
        </nav>
    );
}
