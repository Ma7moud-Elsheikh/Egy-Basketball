import Link from "next/link";
import type { ComponentType } from "react";
import { Stagger } from "@/components/motion/stagger";
import {
    CalendarIcon,
    PinIcon,
    TrophyIcon,
    UserIcon,
    UsersIcon,
    WhistleIcon,
} from "@/components/ui/icons";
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
        label: "اللاعبين",
        description: "الأسماء والمراكز",
        href: routes.players,
        Icon: UserIcon,
        iconClass: "text-emerald-400",
    },
    {
        label: "المدربين",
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
];

// Six shortcuts to the main sections. They sit inside the hero, over the background image.
export function QuickLinks({ className = "" }: { className?: string }) {
    return (
        <nav aria-label="وصول سريع" className={className}>
            <Stagger as="ul" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {quickLinks.map(({ label, description, href, Icon, iconClass }) => (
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
