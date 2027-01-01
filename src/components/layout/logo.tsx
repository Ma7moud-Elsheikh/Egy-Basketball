import Image from "next/image";
import Link from "next/link";
import logoImage from "@/assets/brand/logo.png";
import { siteConfig } from "@/config/site";
import { routes } from "@/lib/routes";

type LogoProps = {
    /** Show the English tagline under the wordmark. */
    showTagline?: boolean;
    /** Load the image with high priority. Use it only for the logo at the top of the page. */
    priority?: boolean;
    className?: string;
};

// Logo image + wordmark. The wordmark is plain text built from the site name:
// the first word is white and the rest is brand orange.
export function Logo({ showTagline = true, priority = false, className = "" }: LogoProps) {
    const [firstWord, ...otherWords] = siteConfig.name.toUpperCase().split(" ");

    return (
        <Link
            href={routes.home}
            className={`flex min-w-0 shrink items-center gap-2 min-[400px]:gap-3 ${className}`}
            aria-label={`${siteConfig.name} - الصفحة الرئيسية`}
        >
            {/* The link already has an accessible name, so the image itself is decorative.
                The faint white glow keeps the dark navy parts of the logo visible on the dark background. */}
            <Image
                src={logoImage}
                alt=""
                priority={priority}
                sizes="160px"
                className="h-8 w-auto shrink-0 min-[400px]:h-10 [filter:drop-shadow(0_0_1px_rgba(255,255,255,0.6))]"
            />
            {/* The Latin wordmark is always laid out left to right and marked as English,
                so screen readers pronounce it with an English voice */}
            <span dir="ltr" lang="en" className="flex flex-col leading-none whitespace-nowrap">
                <span className="font-score text-base font-bold uppercase tracking-normal min-[400px]:text-2xl min-[400px]:tracking-wide">
                    {firstWord} <span className="text-brand">{otherWords.join(" ")}</span>
                </span>
                {showTagline ? (
                    <span className="mt-1 hidden text-xs text-ink-muted sm:block">
                        {siteConfig.taglineEn}
                    </span>
                ) : null}
            </span>
        </Link>
    );
}
