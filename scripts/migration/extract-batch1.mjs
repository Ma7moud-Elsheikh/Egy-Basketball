// Phase 2, batch 1: senior national competitions + WBLA + Super Cup.
//
// Extracts published standings tables and match cards from the client's
// public competition pages, converts them to the Phase-1 data model under
// src/data/imported/ (the mock data is NOT replaced), and keeps the raw
// published tables in published-standings.json for numeric verification
// (see verify.mjs). News: latest Arabic items, title/excerpt/link only.
// Players are intentionally not imported in this batch.
//
// Usage: node scripts/migration/extract-batch1.mjs [--refresh]
import { join } from "node:path";
import {
    BASE,
    IMPORTED_DIR,
    fetchPage,
    fetchStats,
    firstHeading,
    jsonLdEvents,
    linksIn,
    matchCards,
    metaDescription,
    normalizeName,
    pageTitle,
    resultTables,
    standingsTables,
    writeJson,
} from "./lib.mjs";

const SEASON_LABEL = "2026/2027";
// Assumed until the client confirms official rules (flagged in meta.json).
const SCORING = { winPoints: 2, lossPoints: 1, forfeitPoints: 0, awardedWinPoints: 2, awardedLossPoints: 1 };
const TIE_BREAKERS = ["league_points", "head_to_head", "wins", "score_diff", "scored", "name"];

const COMPETITIONS = [
    { slug: "premier-men", paths: ["/p/c-premier-men.html"], gender: "male", scope: "national" },
    { slug: "premier-women", paths: ["/p/c-premier-women.html"], gender: "female", scope: "national" },
    { slug: "premier-b-men", paths: ["/p/c-premier-b-men.html"], gender: "male", scope: "national" },
    { slug: "premier-b-women", paths: ["/p/c-premier-b-women.html"], gender: "female", scope: "national" },
    { slug: "first-men", paths: ["/p/c-first-men.html"], gender: "male", scope: "national" },
    { slug: "first-women", paths: ["/p/c-first-women.html"], gender: "female", scope: "national" },
    { slug: "men-senior", paths: ["/p/c-men-senior.html"], gender: "male", scope: "national" },
    { slug: "super-cup", paths: ["/p/super-cup.html"], gender: "male", scope: "national" },
    {
        slug: "wbla-2026",
        paths: ["/p/wbla-2026-standings.html", "/p/wbla-2026-results.html"],
        gender: "female",
        scope: "international",
        nameEn: "Women's Basketball League Africa 2026",
    },
];

// Cross-check sources: the same tables republished on aggregate pages.
const AGGREGATE_PAGES = ["/p/standings.html", "/p/results.html", "/"];

const competitions = [];
const seasons = [];
const stages = [];
const groups = [];
const participations = [];
const matches = [];
const publishedStandings = [];
const teamsByKey = new Map(); // `${competitionSlug}|${normalizedName}` -> team
const clubsBySlug = new Map();
const sourceRefs = { teamAliases: {}, unassignedMatches: [] };

function slugFromHref(href) {
    if (!href) return null;
    return href.split("/").at(-1).replace(/\.html$/, "");
}

function ensureClub(href, name) {
    const slug = slugFromHref(href);
    if (!slug?.startsWith("club-")) return null;
    if (!clubsBySlug.has(slug)) {
        clubsBySlug.set(slug, {
            id: slug,
            slug,
            name,
            nameEn: null,
            governorateId: null,
            city: null,
            description: null,
            logoUrl: null,
        });
    }
    return clubsBySlug.get(slug);
}

function ensureTeam(competitionSlug, ref) {
    const key = `${competitionSlug}|${normalizeName(ref.name)}`;
    if (!teamsByKey.has(key)) {
        const hrefSlug = slugFromHref(ref.href);
        const club = ensureClub(ref.href, ref.name);
        teamsByKey.set(key, {
            id: `${competitionSlug}--${hrefSlug ?? normalizeName(ref.name).replaceAll(" ", "-")}`,
            slug: hrefSlug ?? `${competitionSlug}-${teamsByKey.size + 1}`,
            name: ref.name,
            nameEn: null,
            shortName: null,
            clubId: club?.id ?? null,
            country: null,
            squadLabel: null,
            logoUrl: null,
        });
    }
    const team = teamsByKey.get(key);
    const alias = slugFromHref(ref.href);
    if (alias && alias !== team.slug) {
        sourceRefs.teamAliases[team.id] = [...new Set([...(sourceRefs.teamAliases[team.id] ?? []), alias])];
    }
    return team;
}

function numericRow(row, header = []) {
    // Columns are matched by header name: the WBLA third-place table uses a
    // different layout (المجموعة/فاز/خسر, no له/عليه) than the group tables.
    const numbers = row.cells.map((cell) => {
        const value = Number(cell.replace(/[^\d-]/g, ""));
        return Number.isFinite(value) && cell.trim() !== "" ? value : null;
    });
    const byHeader = (...names) => {
        const index = header.findIndex((cell) => names.some((name) => cell.trim().startsWith(name)));
        return index >= 0 ? numbers[index] : null;
    };
    const positional = header.length === 0;
    return {
        rank: numbers[0],
        teamName: row.teamLink?.text ?? row.cells[1] ?? "",
        teamHref: row.teamLink?.href ?? null,
        played: positional ? numbers[2] : byHeader("لعب"),
        won: positional ? numbers[3] : byHeader("فوز", "فاز"),
        lost: positional ? numbers[4] : byHeader("خسارة", "خسر"),
        scored: positional ? numbers[5] : byHeader("له"),
        conceded: positional ? numbers[6] : byHeader("عليه"),
        diff: positional ? numbers[7] : byHeader("الفارق"),
        points: positional ? numbers[8] : byHeader("النقاط"),
    };
}

for (const config of COMPETITIONS) {
    let name = config.slug;
    const tables = [];
    const cards = [];
    for (const path of config.paths) {
        const html = await fetchPage(path);
        if (path === config.paths[0]) name = firstHeading(html) || pageTitle(html).split("|")[0].trim();
        for (const table of standingsTables(html)) tables.push({ ...table, sourcePath: path });
        for (const card of matchCards(html)) cards.push({ ...card, sourcePath: path });
        for (const table of resultTables(html)) {
            for (const row of table.rows) {
                cards.push({
                    label: table.heading,
                    date: table.date,
                    statusText: row.note ?? "",
                    matchHref: null,
                    home: row.home,
                    away: row.away,
                    homeScore: row.homeScore,
                    awayScore: row.awayScore,
                    sourcePath: path,
                });
            }
        }
        for (const event of jsonLdEvents(html)) {
            const parsed = event.name.match(/^(.+?)\s+(\d+)\s*[-–]\s*(\d+)\s+(.+?)(?:\s*\|.*)?$/);
            if (!parsed || !event.startDate?.includes("T")) continue;
            cards.push({
                label: event.name,
                date: event.startDate.slice(0, 10),
                startsAt: event.startDate,
                statusText: "",
                matchHref: null,
                home: { href: null, name: parsed[1].trim() },
                away: { href: null, name: parsed[4].trim() },
                homeScore: Number(parsed[2]),
                awayScore: Number(parsed[3]),
                sourcePath: path,
                sourceUrl: event.url ?? null,
            });
        }
    }

    const competitionId = `comp-${config.slug}`;
    const seasonId = `season-${config.slug}-2026-2027`;
    const stageId = `stage-${config.slug}-main`;
    competitions.push({
        id: competitionId,
        slug: config.slug,
        name,
        nameEn: config.nameEn ?? null,
        gender: config.gender,
        scope: config.scope,
        ageGroup: null,
        governorateId: null,
        logoUrl: null,
        description: null,
    });
    seasons.push({
        id: seasonId,
        competitionId,
        label: SEASON_LABEL,
        startDate: null,
        endDate: null,
        isCurrent: true,
    });
    stages.push({
        id: stageId,
        seasonId,
        name: "الدوري",
        type: tables.length > 1 ? "group_stage" : "league",
        order: 1,
        scoringRules: SCORING,
        tieBreakers: TIE_BREAKERS,
        linkedStageId: null,
    });

    const groupByTeamKey = new Map();
    if (tables.length === 0) {
        groups.push({
            id: `group-${config.slug}-main`,
            stageId,
            name: "المجموعة الرئيسية",
            order: 1,
            zones: [],
            isProvisional: true,
            notes: ["لا يوجد جدول ترتيب منشور على صفحة البطولة وقت الاستخراج."],
        });
    }
    tables.forEach((table, tableIndex) => {
        // Cross-group ranking tables (e.g. WBLA third-place ranking) are kept
        // in published-standings.json only; they are not real groups.
        if (table.heading.includes("أصحاب المركز")) {
            publishedStandings.push({
                competitionSlug: config.slug,
                sourcePath: table.sourcePath,
                heading: table.heading,
                header: table.header,
                rows: table.rows.map((row) => numericRow(row, table.header)),
            });
            return;
        }
        const groupId = `group-${config.slug}-${tableIndex + 1}`;
        const playedValues = table.rows.map((row) => numericRow(row).played).filter((v) => v !== null);
        const uneven = new Set(playedValues).size > 1;
        groups.push({
            id: groupId,
            stageId,
            name: table.heading || `المجموعة ${tableIndex + 1}`,
            order: tableIndex + 1,
            zones: [],
            isProvisional: uneven || /حتى|بعد الأسبوع|مؤقت/.test(table.heading),
            notes: [],
        });
        const parsedRows = table.rows.map((row) => numericRow(row, table.header));
        publishedStandings.push({
            competitionSlug: config.slug,
            sourcePath: table.sourcePath,
            heading: table.heading,
            header: table.header,
            rows: parsedRows,
        });
        for (const row of parsedRows) {
            if (!row.teamName) continue;
            const team = ensureTeam(config.slug, { href: row.teamHref, name: row.teamName });
            groupByTeamKey.set(normalizeName(row.teamName), groupId);
            if (!participations.some((p) => p.groupId === groupId && p.teamId === team.id)) {
                participations.push({ id: `part-${groupId}-${team.id}`, groupId, teamId: team.id });
            }
        }
    });

    const seenCards = new Set();
    for (const card of cards) {
        const dedupeKey = [card.date, normalizeName(card.home.name), normalizeName(card.away.name), card.homeScore, card.awayScore].join("|");
        if (seenCards.has(dedupeKey)) continue;
        seenCards.add(dedupeKey);

        const home = ensureTeam(config.slug, card.home);
        const away = ensureTeam(config.slug, card.away);
        if (home.id === away.id) continue;
        const homeGroup = groupByTeamKey.get(normalizeName(card.home.name));
        const awayGroup = groupByTeamKey.get(normalizeName(card.away.name));
        const groupId =
            homeGroup && homeGroup === awayGroup
                ? homeGroup
                : (groups.find((group) => group.stageId === stageId)?.id ?? null);
        if (!groupId || (homeGroup && awayGroup && homeGroup !== awayGroup)) {
            sourceRefs.unassignedMatches.push({ competition: config.slug, label: card.label, home: card.home.name, away: card.away.name });
        }
        if (!groupId) continue;

        const finished = card.homeScore !== null && card.awayScore !== null;
        const forfeit = finished && Math.min(card.homeScore, card.awayScore) === 0 && Math.max(card.homeScore, card.awayScore) === 20;
        matches.push({
            id: `match-${config.slug}-${matches.length + 1}`,
            groupId,
            round: null,
            homeTeamId: home.id,
            awayTeamId: away.id,
            venueId: null,
            // Source cards show a date, not always a time: midnight Cairo is a
            // placeholder and the date-only nature is flagged in meta.json.
            startsAt: card.startsAt ?? `${card.date ?? "2026-01-01"}T00:00:00+02:00`,
            status: finished ? (forfeit ? "forfeit" : "finished") : "scheduled",
            statusNote: card.statusText && card.statusText !== "انتهت" ? card.statusText : null,
            homeScore: card.homeScore,
            awayScore: card.awayScore,
            quarterScores: null,
            period: null,
            postponedTo: null,
            forfeitedByTeamId: forfeit ? (card.homeScore === 0 ? home.id : away.id) : null,
            sourceName: "Egy Basketball",
            sourceUrl: card.sourceUrl ?? (card.matchHref ? `${BASE}/p/${card.matchHref}` : `${BASE}${card.sourcePath}`),
            updatedAt: new Date().toISOString(),
        });
    }

    console.log(
        `${config.slug}: ${tables.length} tables, ${cards.length} cards -> ` +
            `${matches.filter((m) => m.id.startsWith(`match-${config.slug}-`)).length} matches`,
    );
}

// Aggregate pages: keep their published tables/cards raw for cross-checking.
const aggregateExtracts = [];
for (const path of AGGREGATE_PAGES) {
    const html = await fetchPage(path);
    aggregateExtracts.push({
        sourcePath: path,
        title: pageTitle(html),
        tables: standingsTables(html).map((table) => ({
            heading: table.heading,
            header: table.header,
            rows: table.rows.map((row) => numericRow(row, table.header)),
        })),
        resultTables: resultTables(html).map((table) => ({
            heading: table.heading,
            date: table.date,
            rows: table.rows.map((row) => ({
                home: row.home.name,
                away: row.away.name,
                homeScore: row.homeScore,
                awayScore: row.awayScore,
                note: row.note,
            })),
        })),
        cards: matchCards(html).map((card) => ({
            label: card.label,
            date: card.date,
            home: card.home.name,
            away: card.away.name,
            homeScore: card.homeScore,
            awayScore: card.awayScore,
        })),
    });
    console.log(`aggregate ${path}: ${aggregateExtracts.at(-1).tables.length} tables, ${aggregateExtracts.at(-1).cards.length} cards`);
}

// Clubs index: club names/links only (424 clubs exist; batch 1 records the index).
const clubsHtml = await fetchPage("/p/clubs.html");
const clubIndex = [];
for (const link of linksIn(clubsHtml)) {
    const slug = slugFromHref(link.href);
    if (slug?.startsWith("club-") && link.text && !clubIndex.some((club) => club.slug === slug)) {
        clubIndex.push({ slug, name: link.text, sourceUrl: `${BASE}/p/${slug}.html` });
        ensureClub(link.href, link.text);
    }
}
console.log(`clubs index: ${clubIndex.length} clubs`);

// News: latest 24 Arabic items from the news sitemap, title/excerpt/link only.
const newsSitemap = await fetchPage("/sitemap-news.xml");
const newsUrls = [...newsSitemap.matchAll(/<loc>(https:\/\/egybasketball\.com\/p\/news-[^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)]
    .map((match) => ({ url: match[1], lastmod: match[2] }))
    .slice(0, 24);
const newsCategories = [{ id: "news-cat-general", slug: "general", name: "أخبار عامة" }];
const news = [];
for (const item of newsUrls) {
    const html = await fetchPage(item.url);
    const slug = slugFromHref(item.url);
    const dateInSlug = slug.match(/(20\d{2}-\d{2}-\d{2})/)?.[1] ?? item.lastmod;
    news.push({
        id: `news-${slug}`,
        slug,
        title: pageTitle(html).replace(/\s*\|\s*Egy Basketball\s*$/, ""),
        excerpt: metaDescription(html),
        body: null,
        categoryId: "news-cat-general",
        competitionId: slug.includes("wbla") ? "comp-wbla-2026" : slug.includes("super") ? "comp-super-cup" : null,
        clubId: null,
        teamId: null,
        imageUrl: null,
        publishedAt: `${dateInSlug}T12:00:00+02:00`,
        sourceName: "Egy Basketball",
        sourceUrl: item.url,
    });
}
console.log(`news: ${news.length} items (title/excerpt/link only)`);

const teams = [...teamsByKey.values()];
const clubs = [...clubsBySlug.values()];

writeJson(join(IMPORTED_DIR, "competitions.json"), competitions);
writeJson(join(IMPORTED_DIR, "seasons.json"), seasons);
writeJson(join(IMPORTED_DIR, "stages.json"), stages);
writeJson(join(IMPORTED_DIR, "groups.json"), groups);
writeJson(join(IMPORTED_DIR, "teams.json"), teams);
writeJson(join(IMPORTED_DIR, "clubs.json"), clubs);
writeJson(join(IMPORTED_DIR, "club-index.json"), clubIndex);
writeJson(join(IMPORTED_DIR, "participations.json"), participations);
writeJson(join(IMPORTED_DIR, "matches.json"), matches);
writeJson(join(IMPORTED_DIR, "news-categories.json"), newsCategories);
writeJson(join(IMPORTED_DIR, "news.json"), news);
writeJson(join(IMPORTED_DIR, "published-standings.json"), publishedStandings);
writeJson(join(IMPORTED_DIR, "aggregate-extracts.json"), aggregateExtracts);
writeJson(join(IMPORTED_DIR, "source-refs.json"), sourceRefs);
writeJson(join(IMPORTED_DIR, "meta.json"), {
    batch: 1,
    extractedAt: new Date().toISOString(),
    source: BASE,
    seasonLabel: SEASON_LABEL,
    counts: {
        competitions: competitions.length,
        groups: groups.length,
        teams: teams.length,
        clubs: clubs.length,
        clubIndex: clubIndex.length,
        participations: participations.length,
        matches: matches.length,
        publishedTables: publishedStandings.length,
        news: news.length,
    },
    assumptions: [
        "Scoring rules 2/1 with forfeit=0 are assumed from the published tables; official rules still need client confirmation.",
        "Match start times are date-only on the source cards; startsAt uses midnight Africa/Cairo as a placeholder.",
        "Teams are keyed per competition by normalized Arabic name; alternate source slugs are kept in source-refs.json.",
        "Published standings are stored verbatim in published-standings.json because extracted match cards cover only recent rounds for some competitions; computed tables are verified against them in verify.mjs.",
        "No player data and no full news texts were imported in this batch.",
    ],
});

console.log(
    `\nBatch 1: ${competitions.length} competitions, ${teams.length} teams, ${clubs.length} clubs, ` +
        `${matches.length} matches, ${publishedStandings.length} published tables, ${news.length} news`,
);
console.log(`Requests: ${fetchStats.network} network, ${fetchStats.cache} cache`);
