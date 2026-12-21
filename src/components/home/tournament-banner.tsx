import Image from "next/image";
import bannerImage from "@/assets/images/banner.webp";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { competitionCategoryBanner } from "@/lib/competition-banner";
import { routes } from "@/lib/routes";
import { getFeaturedCompetition } from "./competition-overviews";

// Call to action for the featured competition. Renders nothing when there is none.
export async function TournamentBanner() {
    const featured = await getFeaturedCompetition();

    if (!featured) return null;

    const { competition, season } = featured;

    return (
        <section aria-labelledby="tournament-banner-title" className="mt-12">
            {/* `isolate` keeps the background layers below the text inside this banner */}
            <Reveal className="relative isolate overflow-hidden rounded-panel border border-white/10 bg-navy-800 p-6 sm:p-10">
                <Image
                    src={competitionCategoryBanner(competition) ?? bannerImage}
                    alt=""
                    fill
                    sizes="(min-width: 1280px) 1280px, 100vw"
                    className="-z-10 object-cover"
                />
                {/* Dark fade from the text side (the right in this right-to-left layout),
                    so the text stays readable over any part of the image */}
                <div
                    aria-hidden="true"
                    className="absolute inset-0 -z-10 bg-[linear-gradient(to_left,rgba(11,18,32,0.92),rgba(11,18,32,0.6)_55%,rgba(11,18,32,0.2))]"
                />

                <div className="relative max-w-2xl">
                    <h2 id="tournament-banner-title" className="font-display text-3xl sm:text-4xl">
                        {competition.name}
                    </h2>
                    {season ? (
                        <p className="mt-2 text-lg text-ink-muted">
                            موسم <span dir="ltr">{season.label}</span>
                        </p>
                    ) : null}
                    <Button
                        href={routes.competition(competition.slug)}
                        size="lg"
                        className="mt-6"
                    >
                        عرض تفاصيل البطولة
                    </Button>
                </div>
            </Reveal>
        </section>
    );
}
