// Phase 2, news batch: extract ALL Arabic news items from sitemap-news.xml
// (title/excerpt/date/category/image-reference/link only — never full text,
// never downloaded images), merge with the 24 items from batch 1, and link
// each item to a competition/club/team only on explicit evidence:
//   - an entity link inside the page (club-*/t-*/c-* slugs we know), or
//   - a unique club name mentioned verbatim in title/excerpt, or
//   - an unambiguous competition keyword in the slug (wbla, super-cup...).
// Anything uncertain stays null and is logged in news-extracts.json.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
    BASE,
    IMPORTED_DIR,
    decodeEntities,
    fetchPage,
    fetchStats,
    linksIn,
    metaDescription,
    pageTitle,
    stripTags,
    writeJson,
} from "./lib.mjs";

const readJson = (name) => JSON.parse(readFileSync(join(IMPORTED_DIR, name), "utf8"));
const competitions = readJson("competitions.json");
const clubs = readJson("clubs.json");
const teams = readJson("teams.json");
const existing = readJson("news.json");
const meta = readJson("meta.json");

// --- lookup tables -----------------------------------------------------------
const clubBySlug = new Map(clubs.map((club) => [club.slug, club]));
const teamBySlug = new Map();
for (const team of teams) {
    if (!teamBySlug.has(team.slug)) teamBySlug.set(team.slug, []);
    teamBySlug.get(team.slug).push(team);
}
// Unique club names (verbatim mention = explicit link). Names shared by
// several club records are ambiguous and never used for linking.
const clubNameCounts = new Map();
for (const club of clubs) clubNameCounts.set(club.name, (clubNameCounts.get(club.name) ?? 0) + 1);
const uniqueClubs = clubs
    .filter((club) => clubNameCounts.get(club.name) === 1 && club.name.length >= 4)
    .sort((a, b) => b.name.length - a.name.length);

const compBySlug = new Map(competitions.map((comp) => [comp.slug, comp]));
// Unambiguous slug keywords -> competition slug (only the named senior set).
const SLUG_COMPETITION = [
    [/wbla/, "wbla-2026"],
    [/super-?cup|supercup/, "super-cup"],
    [/premier-b-(men|رجال)/, "premier-b-men"],
    [/premier-b-(women|سيدات)/, "premier-b-women"],
    [/first-(division-)?men|first-men/, "first-men"],
    [/first-(division-)?women|first-women/, "first-women"],
];

// Derived categories (transparent keyword rules on slug+title; the source
// site publishes hashtags, not a category taxonomy).
const CATEGORIES = [
    { id: "news-cat-results", slug: "results", name: "نتائج" },
    { id: "news-cat-international", slug: "international", name: "بطولات دولية" },
    { id: "news-cat-pros", slug: "pros-abroad", name: "محترفون بالخارج" },
    { id: "news-cat-youth", slug: "youth", name: "ناشئون" },
    { id: "news-cat-general", slug: "general", name: "أخبار عامة" },
];
function categorize(slug, title) {
    const text = `${slug} ${title}`;
    if (/wbla|africa|3x3|بطولة إفريقيا|أفريقيا|دولي/.test(text)) return "news-cat-international";
    if (/محترف|الدوري الكوري|lg|nba|أوروبا/.test(text) && /مرعي|محترف|كوري/.test(text))
        return "news-cat-pros";
    if (/u1[0-9]|u20|ناشئ|تحت \d+|minibasket|ميني/.test(text)) return "news-cat-youth";
    if (/result|نتائج|فوز|يكسب|كسب|\d+\s*[-–]\s*\d+/.test(text)) return "news-cat-results";
    return "news-cat-general";
}

function ogImage(html) {
    const match =
        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/) ??
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/);
    return match ? decodeEntities(match[1]) : null;
}

function datePublished(html) {
    const match = html.match(/"datePublished"\s*:\s*"([^"]+)"/);
    return match ? match[1] : null;
}

function sourceNote(html) {
    const match = html.match(/<p class="src">(.*?)<\/p>/s);
    return match ? stripTags(match[1]).replace(/^المصدر:\s*/, "") : null;
}

function hashtags(html) {
    return [...html.matchAll(/<p class="tags"[^>]*>(.*?)<\/p>/gs)].flatMap((match) =>
        stripTags(match[1]).split(/\s+/).filter((tag) => tag.startsWith("#")),
    );
}

// --- sitemap -----------------------------------------------------------------
const sitemap = await fetchPage("/sitemap-news.xml");
const allUrls = [...sitemap.matchAll(/<loc>(https:\/\/egybasketball\.com\/[^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)].map(
    (match) => ({ url: match[1], lastmod: match[2] ?? null }),
);
const arabicUrls = allUrls.filter((item) => /\/p\/news-[^/]+\.html$/.test(item.url));
console.log(
    `sitemap-news: ${allUrls.length} URLs, ${arabicUrls.length} Arabic news items, ` +
        `${existing.length} already imported`,
);

const bySlug = new Map(existing.map((item) => [item.slug, item]));
const log = [];
const failures = [];

for (const item of arabicUrls) {
    const slug = item.url.match(/\/p\/(news-[^/]+)\.html$/)[1];
    let html;
    try {
        html = await fetchPage(item.url);
    } catch (error) {
        if (String(error.message).startsWith("STOP:")) throw error;
        failures.push({ slug, url: item.url, error: String(error.message) });
        continue;
    }

    const title = pageTitle(html).replace(/\s*\|\s*Egy Basketball\s*$/, "");
    const excerpt = metaDescription(html);
    const published =
        datePublished(html) ??
        `${slug.match(/(20\d{2}-\d{2}-\d{2})/)?.[1] ?? item.lastmod ?? "2026-01-01"}T12:00:00+02:00`;
    const src = sourceNote(html);

    // Explicit entity links inside the page.
    const entitySlugs = [
        ...new Set(
            linksIn(html)
                .map((link) => link.href.match(/(?:^|\/)p\/((?:club|t|c|s|st)-[^/]+)\.html(?:[?#].*)?$/)?.[1])
                .filter(Boolean),
        ),
    ];
    let clubId = null;
    let teamId = null;
    let competitionId = null;
    const evidence = [];

    for (const entitySlug of entitySlugs) {
        if (!clubId && clubBySlug.has(entitySlug)) {
            clubId = clubBySlug.get(entitySlug).id;
            evidence.push(`club link ${entitySlug}`);
        }
        if (!teamId && teamBySlug.get(entitySlug)?.length === 1) {
            teamId = teamBySlug.get(entitySlug)[0].id;
            evidence.push(`team link ${entitySlug}`);
        }
        const compSlug = entitySlug.replace(/^c-/, "");
        if (!competitionId && compBySlug.has(compSlug)) {
            competitionId = compBySlug.get(compSlug).id;
            evidence.push(`competition link ${entitySlug}`);
        }
    }
    if (!competitionId) {
        for (const [pattern, compSlug] of SLUG_COMPETITION) {
            if (pattern.test(slug) && compBySlug.has(compSlug)) {
                competitionId = compBySlug.get(compSlug).id;
                evidence.push(`slug keyword -> ${compSlug}`);
                break;
            }
        }
    }
    if (!clubId) {
        const mentioned = uniqueClubs.filter(
            (club) => title.includes(club.name) || excerpt.includes(club.name),
        );
        // Only link when exactly one club is mentioned (two = a match report
        // between clubs; picking one would be a guess).
        if (mentioned.length === 1) {
            clubId = mentioned[0].id;
            evidence.push(`unique club mention «${mentioned[0].name}»`);
        } else if (mentioned.length > 1) {
            evidence.push(`multiple clubs mentioned (${mentioned.map((c) => c.name).join("، ")}) — left unlinked`);
        }
    }
    if (clubId && !teamId) {
        const clubTeams = teams.filter((team) => team.clubId === clubId);
        if (clubTeams.length === 1) {
            teamId = clubTeams[0].id;
            evidence.push("club has exactly one team");
        }
    }

    const record = {
        id: `news-${slug}`,
        slug,
        title,
        excerpt,
        body: null,
        categoryId: categorize(slug, title),
        competitionId,
        clubId,
        teamId,
        imageUrl: ogImage(html),
        publishedAt: published,
        sourceName: src && src.length <= 80 ? src : "Egy Basketball",
        sourceUrl: item.url,
    };
    const wasExisting = bySlug.has(slug);
    bySlug.set(slug, record);
    log.push({
        slug,
        wasExisting,
        categoryId: record.categoryId,
        competitionId,
        clubId,
        teamId,
        evidence,
        entityLinks: entitySlugs,
        hashtags: hashtags(html),
        sourceNote: src,
        hasImage: Boolean(record.imageUrl),
        hasDatePublished: Boolean(datePublished(html)),
    });
}

const news = [...bySlug.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
const linked = {
    competition: news.filter((item) => item.competitionId).length,
    club: news.filter((item) => item.clubId).length,
    team: news.filter((item) => item.teamId).length,
    any: news.filter((item) => item.competitionId || item.clubId || item.teamId).length,
};
const categoryCounts = Object.fromEntries(
    CATEGORIES.map((cat) => [cat.slug, news.filter((item) => item.categoryId === cat.id).length]),
);

writeJson(join(IMPORTED_DIR, "news.json"), news);
writeJson(join(IMPORTED_DIR, "news-categories.json"), CATEGORIES);
writeJson(join(IMPORTED_DIR, "news-extracts.json"), {
    sitemapTotal: allUrls.length,
    arabicItems: arabicUrls.length,
    failures,
    linked,
    categoryCounts,
    items: log,
});
meta.batch = "3+news";
meta.extractedAt = new Date().toISOString();
meta.counts.news = news.length;
const newsAssumption =
    "News batch: all Arabic sitemap-news items imported as title/excerpt/date/category/image-reference/link only; imageUrl points at the client's site and is not re-hosted. Categories are derived by transparent keyword rules (source publishes hashtags, kept in news-extracts.json). News->competition/club/team links use explicit evidence only (entity links, unique club mention, unambiguous slug keyword); uncertain items stay unlinked and are logged.";
if (!meta.assumptions.includes(newsAssumption)) meta.assumptions.push(newsAssumption);
writeJson(join(IMPORTED_DIR, "meta.json"), meta);

console.log(
    `\nNews batch: ${existing.length} -> ${news.length} items ` +
        `(${arabicUrls.length} Arabic in sitemap, ${failures.length} failures)`,
);
console.log(`Linked: competition ${linked.competition}, club ${linked.club}, team ${linked.team}, any ${linked.any}`);
console.log(`Categories: ${JSON.stringify(categoryCounts)}`);
console.log(`Requests: ${fetchStats.network} network, ${fetchStats.cache} cache`);
if (failures.length) console.log("Failures:", failures);
