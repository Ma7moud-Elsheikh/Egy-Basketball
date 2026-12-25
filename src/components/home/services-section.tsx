import { EntityArtwork } from "@/components/ui/entity-artwork";
import {
    ArrowLeftIcon,
    BasketballIcon,
    PinIcon,
    StarIcon,
    TrophyIcon,
    UserIcon,
    UsersIcon,
} from "@/components/ui/icons";
import { SectionHeading } from "@/components/ui/section-heading";
import { routes } from "@/lib/routes";
import Link from "next/link";

// Community services mirrored from the client's home page banners:
// academy training, return to basket, directory/venue registration,
// opportunities, learning, history and Alexandria.
const services = [
    {
        title: "أكاديمية العودة للسلة",
        description: "احجز تقييمك المجاني وابدأ التدريب الخاص أو في مجموعات صغيرة.",
        href: routes.academy,
        Icon: BasketballIcon,
    },
    {
        title: "ارجع للباسكت",
        description: "سجّل للعب المجتمعي مع لاعبين في منطقتك ومستواك.",
        href: routes.returnToBasket,
        Icon: UsersIcon,
    },
    {
        title: "سجّل نفسك في الدليل",
        description: "مدرب، حكم، إداري، نادٍ أو أكاديمية — التسجيل يُراجَع قبل النشر.",
        href: routes.register,
        Icon: UserIcon,
    },
    {
        title: "سجّل ملعبك أو أكاديميتك",
        description: "أضف مكانك إلى الدليل ليصل إليه اللاعبون والفرق.",
        href: routes.registerVenue,
        Icon: PinIcon,
    },
    {
        title: "الفرص",
        description: "اختبارات وتجارب أداء ووظائف في كرة السلة المصرية.",
        href: routes.opportunities,
        Icon: TrophyIcon,
    },
    {
        title: "تعلّم كرة السلة",
        description: "أساسيات ومهارات وقوانين وسلامة للمبتدئين والعائدين.",
        href: routes.learn,
        Icon: StarIcon,
    },
] as const;

export function ServicesSection() {
    return (
        <section aria-labelledby="home-services" className="mt-14">
            <SectionHeading id="home-services" title="خدمات المجتمع والتسجيل" />
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {services.map(({ title, description, href, Icon }) => (
                    <li key={href}>
                        <Link
                            href={href}
                            className="group relative flex h-full flex-col gap-4 overflow-hidden rounded-card border border-white/10 bg-[linear-gradient(160deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02))] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-brand/60 hover:shadow-[0_16px_40px_-16px_rgba(242,106,27,0.45)]"
                        >
                            <span
                                aria-hidden="true"
                                className="absolute inset-x-0 top-0 h-1 origin-right scale-x-0 bg-[linear-gradient(to_left,#f26a1b,#ffb347)] transition-transform duration-300 group-hover:scale-x-100"
                            />
                            <EntityArtwork seed={title} label={title} className="h-28 w-full" />
                            <span className="flex items-center justify-between">
                                <span className="flex size-12 items-center justify-center rounded-2xl bg-brand/15 text-brand transition-colors duration-300 group-hover:bg-brand group-hover:text-white">
                                    <Icon className="size-6" />
                                </span>
                                <ArrowLeftIcon className="size-5 text-ink-muted transition-all duration-300 group-hover:-translate-x-1 group-hover:text-brand" />
                            </span>
                            <span className="wrap-break-word text-lg font-bold leading-snug">
                                {title}
                            </span>
                            <span className="wrap-break-word text-sm leading-7 text-ink-muted">
                                {description}
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}
