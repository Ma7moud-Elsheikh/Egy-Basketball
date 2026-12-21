import Image from "next/image";
import heroImage from "@/assets/images/hero.webp";
import { siteConfig } from "@/config/site";
import { HeroSlogan } from "./hero-slogan";
import { QuickLinks } from "./quick-links";

// Top of the home page: a compact full-width background photo with the site
// name on the left, the slogan on the right and the quick-link cards below.
//
// Height is deliberately NOT a full screen: matches, results and standings
// are what visitors come for, so the hero only introduces the site and the
// match sections start right after it, visible without a long scroll.
//
// The page is right to left, but this block places things by physical side (name on the LEFT,
// slogan on the RIGHT), so the layout rows are forced to left-to-right. The Arabic tagline and the
// cards switch back to right-to-left inside them.
//
// The title is not animated on purpose: it is the largest element on the first screen,
// and hiding it until JavaScript runs would delay it.
export function Hero() {
    const [firstWord, ...otherWords] = siteConfig.name.toUpperCase().split(" ");

    return (
        <section
            aria-labelledby="hero-title"
            // `isolate` keeps the background layers below the content
            className="relative isolate flex flex-col overflow-hidden border-b border-white/10 bg-navy-900"
        >
            {/* The image is the LCP element of the page, so it is loaded with high priority.
                It spans the whole screen width, so the browser may need a large version of it. */}
            <Image
                src={heroImage}
                alt=""
                fill
                priority
                sizes="100vw"
                className="-z-10 object-cover"
            />
            {/* Dark layers keep the text readable: an even tint on phones, a fade from the left on larger screens,
                and a fade from the bottom behind the cards */}
            <div aria-hidden="true" className="absolute inset-0 -z-10 bg-navy-900/55 sm:bg-transparent" />
            <div
                aria-hidden="true"
                className="absolute inset-0 -z-10 bg-[linear-gradient(to_right,rgba(11,18,32,0.88),rgba(11,18,32,0.5)_55%,rgba(11,18,32,0.15))]"
            />
            <div
                aria-hidden="true"
                className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(11,18,32,0.8),transparent_55%)]"
            />

            {/* The content stays inside the same container width as the rest of the page */}
            <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
                <div dir="ltr" className="flex flex-col items-start gap-10 lg:flex-row lg:justify-between">
                    <div>
                        {/* The English text is marked with lang="en" so screen readers use an English voice */}
                        <h1
                            id="hero-title"
                            lang="en"
                            className="font-score text-4xl font-bold uppercase leading-none tracking-wide sm:text-6xl xl:text-7xl"
                        >
                            {firstWord} <span className="text-brand">{otherWords.join(" ")}</span>
                        </h1>
                        <p lang="en" className="mt-3 text-xl font-medium sm:text-2xl">
                            {siteConfig.taglineEn}
                        </p>
                        <p dir="rtl" className="font-display mt-2 text-left text-2xl text-ink-soft sm:text-3xl">
                            {siteConfig.taglineAr}
                        </p>
                    </div>

                    <HeroSlogan className="mt-6 self-end lg:mr-6 lg:mt-4 lg:self-auto" />
                </div>

                <div dir="ltr">
                    <div dir="rtl" className="lg:max-w-[68%]">
                        <QuickLinks />
                    </div>
                </div>
            </div>
        </section>
    );
}
