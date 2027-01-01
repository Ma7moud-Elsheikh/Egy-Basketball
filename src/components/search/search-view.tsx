import Link from "next/link";
import type { ReactNode } from "react";
import { MatchCard } from "@/components/matches/match-card";
import { NewsCard } from "@/components/news/news-card";
import { CoachList } from "@/components/coaches/coach-list";
import { PlayerList } from "@/components/players/player-list";
import { clubLocationLabel, clubTeamsLabel } from "@/components/clubs/club-card";
import { TeamCard } from "@/components/teams/team-card";
import { SearchIcon } from "@/components/ui/icons";
import { TeamLogo } from "@/components/ui/team-logo";
import { SectionHeading } from "@/components/ui/section-heading";
import { CardSkeleton, EmptyState, Skeleton } from "@/components/ui/states";
import { VenueCard } from "@/components/venues/venue-card";
import { getDataAvailability, searchAll } from "@/lib/data";
import { getAgeGroupLabel, getGenderLabel } from "@/lib/labels";
import { firstParam, type SearchParams } from "@/lib/params";
import { routes } from "@/lib/routes";
import { normalizeSearchText } from "@/lib/text";
import { buildHref } from "@/lib/url";
import { SearchForm } from "./search-form";

// Results shown per type. Each section links to its full list page when there are more.
const LIMIT_PER_TYPE = 6;
// Matches the minimum used by the data layer: shorter queries return nothing.
const MIN_QUERY_LENGTH = 2;
// A very long query is cut, so a strange request cannot slow the search down.
const MAX_QUERY_LENGTH = 100;

type ResultSectionProps = {
    id: string;
    title: string;
    /** Link to the full list page. Omit it for types that have no text search page. */
    viewAllHref?: string;
    children: ReactNode;
};

function ResultSection({ id, title, viewAllHref, children }: ResultSectionProps) {
    return (
        <section aria-labelledby={id} className="mt-10">
            <SectionHeading
                id={id}
                title={title}
                href={viewAllHref}
                linkLabel="عرض كل النتائج"
            />
            <div className="mt-4">{children}</div>
        </section>
    );
}

// Content of the search page. It reads the URL, so the page wraps it in <Suspense>.
// PRIVACY: searchAll only searches public players, so hidden ones can never show up here.
export async function SearchView({ searchParams }: { searchParams: Promise<SearchParams> }) {
    const params = await searchParams;
    const query = firstParam(params.q)?.slice(0, MAX_QUERY_LENGTH);

    // A new key resets the field after every navigation
    const form = <SearchForm key={query ?? ""} query={query} />;

    if (!query) {
        const { hasPlayers } = await getDataAvailability();
        return (
            <>
                {form}
                <EmptyState
                    className="mt-8"
                    icon={<SearchIcon className="size-7" />}
                                        title="ابدأ البحث"
                    description={
                        hasPlayers
                            ? "اكتب اسم نادٍ أو فريق أو لاعب أو مدرب أو بطولة أو ملعب أو مباراة أو خبر أو صفحة إحصائيات."
                            : "اكتب اسم نادٍ أو فريق أو بطولة أو ملعب أو مباراة أو خبر أو صفحة إحصائيات."
                    }
                />
            </>
        );
    }

    if (normalizeSearchText(query).length < MIN_QUERY_LENGTH) {
        return (
            <>
                {form}
                <EmptyState
                    className="mt-8"
                    icon={<SearchIcon className="size-7" />}
                    title="اكتب حرفين على الأقل"
                    description="كلمة البحث قصيرة جداً. اكتب حرفين أو أكثر."
                />
            </>
        );
    }

    const results = await searchAll(query, LIMIT_PER_TYPE);

    const total =
        results.clubs.length +
        results.teams.length +
        results.competitions.length +
        results.players.length +
        results.coaches.length +
        results.venues.length +
        results.matches.length +
        results.news.length +
        results.statsPages.length;

    if (total === 0) {
        return (
            <>
                {form}
                <EmptyState
                    className="mt-8"
                    icon={<SearchIcon className="size-7" />}
                    title={`لا توجد نتائج لـ «${query}»`}
                    description="جرّب كلمات أخرى، أو اكتب جزءاً من الاسم، أو تأكد من كتابة الكلمة."
                />
            </>
        );
    }

    return (
        <>
            {form}
            <p className="mt-6 text-ink-muted">
                نتائج البحث عن «<span className="font-medium text-ink">{query}</span>»
            </p>

            {results.statsPages.length > 0 ? (
                <ResultSection
                    id="search-stats"
                    title="الإحصائيات"
                    viewAllHref={routes.stats}
                >
                    <ul className="grid gap-3 sm:grid-cols-2">
                        {results.statsPages.map((page) => (
                            <li key={page.id}>
                                <Link
                                    href={routes.statsPage(page.slug)}
                                    className="surface-solid rounded-card flex min-h-16 flex-col justify-center gap-1 p-4 transition-colors hover:bg-navy-700"
                                >
                                    <span className="block break-words font-bold leading-snug">
                                        {page.title}
                                    </span>
                                    <span className="block break-words text-sm leading-snug text-ink-muted">
                                        {page.matchedLabel}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </ResultSection>
            ) : null}

            {results.clubs.length > 0 ? (
                <ResultSection
                    id="search-clubs"
                    title="الأندية"
                    viewAllHref={buildHref(routes.clubs, { q: query })}
                >
                    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {results.clubs.map((club) => (
                            <li key={club.id}>
                                <Link
                                    href={routes.club(club.slug)}
                                    className="surface-solid rounded-card flex min-h-16 items-center gap-4 p-4 transition-colors hover:bg-navy-700"
                                >
                                    <TeamLogo team={club} className="size-12" />
                                    <span className="min-w-0">
                                        <span className="block break-words font-bold leading-snug">
                                            {club.name}
                                        </span>
                                        {club.nameEn ? (
                                            <span
                                                dir="ltr"
                                                className="block break-words text-right text-xs leading-snug text-ink-muted"
                                            >
                                                {club.nameEn}
                                            </span>
                                        ) : null}
                                        <span className="block break-words text-sm leading-snug text-ink-muted">
                                            {[clubLocationLabel(club) ?? "المنطقة غير محددة", clubTeamsLabel(club)]
                                                .filter(Boolean)
                                                .join(" · ")}
                                        </span>
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </ResultSection>
            ) : null}

            {results.teams.length > 0 ? (
                <ResultSection
                    id="search-teams"
                    title="الفرق"
                    viewAllHref={buildHref(routes.teams, { q: query })}
                >
                    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {results.teams.map((team) => (
                            <li key={team.id}>
                                <TeamCard team={team} />
                            </li>
                        ))}
                    </ul>
                </ResultSection>
            ) : null}

            {results.competitions.length > 0 ? (
                <ResultSection id="search-competitions" title="البطولات">
                    <ul className="grid gap-3 sm:grid-cols-2">
                        {results.competitions.map((competition) => (
                            <li key={competition.id}>
                                <Link
                                    href={routes.competition(competition.slug)}
                                    className="surface-solid rounded-card flex min-h-16 items-center gap-4 p-4 transition-colors hover:bg-navy-700"
                                >
                                    <TeamLogo team={competition} className="size-12" />
                                    <span className="min-w-0">
                                        <span className="block break-words font-bold leading-snug">
                                            {competition.name}
                                        </span>
                                        <span className="block break-words text-sm leading-snug text-ink-muted">
                                            {getAgeGroupLabel(competition.ageGroup)} ·{" "}
                                            {getGenderLabel(
                                                competition.gender,
                                                competition.ageGroup,
                                            )}
                                        </span>
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </ResultSection>
            ) : null}

            {results.players.length > 0 ? (
                <ResultSection
                    id="search-players"
                    title="اللاعبون"
                    viewAllHref={buildHref(routes.players, { q: query })}
                >
                    <PlayerList players={results.players} showTeam />
                </ResultSection>
            ) : null}

            {results.coaches.length > 0 ? (
                <ResultSection
                    id="search-coaches"
                    title="المدربون"
                    viewAllHref={buildHref(routes.coaches, { q: query })}
                >
                    <CoachList coaches={results.coaches} showTeam />
                </ResultSection>
            ) : null}

            {results.venues.length > 0 ? (
                <ResultSection
                    id="search-venues"
                    title="الملاعب"
                    viewAllHref={buildHref(routes.venues, { q: query })}
                >
                    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {results.venues.map((venue) => (
                            <li key={venue.id}>
                                <VenueCard venue={venue} />
                            </li>
                        ))}
                    </ul>
                </ResultSection>
            ) : null}

            {results.matches.length > 0 ? (
                <ResultSection id="search-matches" title="المباريات">
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {results.matches.map((match) => (
                            <MatchCard key={match.id} match={match} />
                        ))}
                    </div>
                </ResultSection>
            ) : null}

            {results.news.length > 0 ? (
                <ResultSection
                    id="search-news"
                    title="الأخبار"
                    viewAllHref={buildHref(routes.news, { q: query })}
                >
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {results.news.map((article) => (
                            <NewsCard key={article.id} article={article} />
                        ))}
                    </div>
                </ResultSection>
            ) : null}
        </>
    );
}

/** Loading placeholder with the same structure as the content above. */
export function SearchSkeleton() {
    return (
        <div aria-hidden="true">
            <Skeleton className="mt-6 h-28 w-full" />
            <Skeleton className="mt-10 h-9 w-40" />
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <CardSkeleton lines={1} />
                <CardSkeleton lines={1} />
                <CardSkeleton lines={1} />
            </div>
        </div>
    );
}
