import {
    getArticleBySlug,
    getCoachProfile,
    getCompetitionBySlug,
    getMatchById,
    getTeamBySlug,
    getVenueBySlug,
} from "@/lib/data";
import { routes } from "@/lib/routes";
import {
    articleJsonLd,
    breadcrumbJsonLd,
    detailCrumbs,
    matchJsonLd,
    teamJsonLd,
    venueJsonLd,
} from "@/lib/structured-data";
import { JsonLd } from "./json-ld";

// Structured data of each detail page. Every component loads its own item,
// renders nothing when the item does not exist, and sits inside its own <Suspense> on the page.

type IdParams = { params: Promise<{ id: string }> };
type SlugParams = { params: Promise<{ slug: string }> };

export async function MatchStructuredData({ params }: IdParams) {
    const { id } = await params;

    const match = await getMatchById(id);
    if (!match) return null;

    const title = `${match.homeTeam.name} ضد ${match.awayTeam.name}`;

    return (
        <JsonLd
            data={[
                matchJsonLd(match),
                breadcrumbJsonLd(detailCrumbs("المباريات", routes.matches, title, routes.match(match.id))),
            ]}
        />
    );
}

export async function CompetitionStructuredData({ params }: SlugParams) {
    const { slug } = await params;

    const competition = await getCompetitionBySlug(slug);
    if (!competition) return null;

    return (
        <JsonLd
            data={[
                breadcrumbJsonLd(
                    detailCrumbs(
                        "البطولات",
                        routes.competitions,
                        competition.name,
                        routes.competition(competition.slug),
                    ),
                ),
            ]}
        />
    );
}

export async function TeamStructuredData({ params }: SlugParams) {
    const { slug } = await params;

    const team = await getTeamBySlug(slug);
    if (!team) return null;

    return (
        <JsonLd
            data={[
                teamJsonLd(team),
                breadcrumbJsonLd(detailCrumbs("الفرق", routes.teams, team.name, routes.team(team.slug))),
            ]}
        />
    );
}

export async function VenueStructuredData({ params }: SlugParams) {
    const { slug } = await params;

    const venue = await getVenueBySlug(slug);
    if (!venue) return null;

    return (
        <JsonLd
            data={[
                venueJsonLd(venue),
                breadcrumbJsonLd(
                    detailCrumbs("الملاعب", routes.venues, venue.name, routes.venue(venue.slug)),
                ),
            ]}
        />
    );
}

// Coaches only get a breadcrumb: persons are never described in structured data.
export async function CoachStructuredData({ params }: IdParams) {
    const { id } = await params;

    const profile = await getCoachProfile(id);
    if (!profile) return null;

    return (
        <JsonLd
            data={[
                breadcrumbJsonLd(
                    detailCrumbs("المدربين", routes.coaches, profile.fullName, routes.coach(profile.personId)),
                ),
            ]}
        />
    );
}

export async function ArticleStructuredData({ params }: SlugParams) {
    const { slug } = await params;

    const article = await getArticleBySlug(slug);
    if (!article) return null;

    return (
        <JsonLd
            data={[
                articleJsonLd(article),
                breadcrumbJsonLd(
                    detailCrumbs("الأخبار", routes.news, article.title, routes.article(article.slug)),
                ),
            ]}
        />
    );
}
