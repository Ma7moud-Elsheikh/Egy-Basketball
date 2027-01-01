import type { Metadata } from "next";
import { Suspense } from "react";
import { CompetitionsSection } from "@/components/home/competitions-section";
import { Hero } from "@/components/home/hero";
import { LatestNews } from "@/components/home/latest-news";
import { LiveNow } from "@/components/home/live-now";
import { PollSection } from "@/components/home/poll-section";
import { ServicesSection } from "@/components/home/services-section";
import { SectionSkeleton } from "@/components/home/section-skeleton";
import { StandingsSection } from "@/components/home/standings-section";
import { TodayMatches, TodayMatchesSkeleton } from "@/components/home/today-matches";
import { TournamentBanner } from "@/components/home/tournament-banner";
import { U14StatsSection } from "@/components/home/u14-stats-section";
import { JsonLd } from "@/components/seo/json-ld";
import { routes } from "@/lib/routes";
import { organizationJsonLd, websiteJsonLd } from "@/lib/structured-data";

// The title and description come from the layout. Only the canonical link is added here.
export const metadata: Metadata = {
    alternates: { canonical: routes.home },
};

// Home page. Sections that read data sit in their own <Suspense> boundary,
// because the data functions read the clock (see src/lib/time.ts).
export default function Home() {
    return (
        <main>
            <JsonLd data={[websiteJsonLd(), organizationJsonLd()]} />

            {/* The hero spans the full page width, so it sits outside the width-limited container below.
                It also holds the quick-link cards. */}
            <Hero />

            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                {/* No fallback: the strip must not take space when nothing is live */}
                <Suspense fallback={null}>
                    <LiveNow />
                </Suspense>

                <Suspense fallback={<TodayMatchesSkeleton />}>
                    <TodayMatches />
                </Suspense>

                {/* In a right-to-left layout the first column sits on the right */}
                <div className="mt-12 grid gap-8 lg:grid-cols-5">
                    {/* min-w-0: without it the standings table's min-content
                        widens the column past the viewport at 1280px and the
                        table is clipped instead of scrolling inside its card */}
                    <div className="min-w-0 lg:col-span-3">
                        <Suspense fallback={<SectionSkeleton />}>
                            <StandingsSection />
                        </Suspense>
                    </div>
                    <div className="min-w-0 lg:col-span-2">
                        <Suspense fallback={<SectionSkeleton />}>
                            <CompetitionsSection />
                        </Suspense>
                    </div>
                </div>

                <Suspense fallback={null}>
                    <U14StatsSection />
                </Suspense>

                <Suspense fallback={null}>
                    <PollSection />
                </Suspense>

                <Suspense
                    fallback={
                        <SectionSkeleton
                            cards={3}
                            gridClassName="md:grid-cols-3"
                            className="mt-12"
                        />
                    }
                >
                    <LatestNews />
                </Suspense>

                <ServicesSection />

                <Suspense fallback={null}>
                    <TournamentBanner />
                </Suspense>
            </div>
        </main>
    );
}
