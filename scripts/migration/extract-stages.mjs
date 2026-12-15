// Phase 2, batch 2: the 263 Arabic stage pages (st-*.html).
//
// Extracts every stage page listed in the sitemaps: match cards, published
// standings tables and group structure, then merges them into
// src/data/imported/ on top of batch 1 (the mock data is NOT replaced).
// This completes the senior competitions whose competition pages only showed
// recent rounds. Re-running is idempotent: batch-2 records (ids containing
// "-st-") are stripped and rebuilt; fetching is polite and cached via lib.mjs.
//
// Usage: node scripts/migration/extract-stages.mjs [--refresh] [--only st-1,st-100]
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
    BASE,
    IMPORTED_DIR,
    fetchPage,
    fetchStats,
    firstHeading,
    linksIn,
    matchCards,
    normalizeName,
    pageTitle,
    standingsTables,
    stripTags,
    writeJson,
} from "./lib.mjs";

const SCORING = { winPoints: 2, lossPoints: 1, forfeitPoints: 0, awardedWinPoints: 2, awardedLossPoints: 1 };
const TIE_BREAKERS = ["league_points", "head_to_head", "wins", "score_diff", "scored", "name"];
const read = (name) => JSON.parse(readFileSync(join(IMPORTED_DIR, name), "utf8"));
const slugFromHref = (href) => (href ? href.split("/").at(-1).replace(/\.html$/, "") : null);
const hash8 = (text) => createHash("sha1").update(text).digest("hex").slice(0, 8);

// --- Load batch 1 and strip any previous batch-2 records (idempotent). ---
const competitions = read("competitions.json").filter((c) => !c.id.startsWith("comp-src-"));
const seasons = read("seasons.json").filter((s) => !s.id.startsWith("season-src-"));
const stages = read("stages.json").filter((s) => !s.id.startsWith("stage-st-"));
const groups = read("groups.json").filter((g) => !g.id.startsWith("group-st-"));
const participations = read("participations.json").filter((p) => !p.groupId.startsWith("group-st-"));
const matches = read("matches.json").filter((m) => !m.id.startsWith("match-st-"));
const publishedStandings = read("published-standings.json").filter(
    (t) => !/^\/p\/st-\d+\.html$/.test(t.sourcePath ?? ""),
);
const teams = read("teams.json").filter((t) => t.importBatch !== 2);
const clubs = read("clubs.json").filter((c) => c.importBatch !== 2);
const clubIndex = read("club-index.json");
const sourceRefs = read("source-refs.json");
sourceRefs.teamAliases ??= {};
sourceRefs.matchConflicts = [];
const clubNameBySlug = new Map(clubIndex.map((c) => [c.slug, c.name]));
const clubsBySlug = new Map(clubs.map((c) => [c.slug, c]));
const batch1CompetitionSlugs = new Set(competitions.map((c) => c.slug));
for (const team of teams) {
    if (team.clubId && !clubsBySlug.has(team.clubId)) {
        const club = {
            id: team.clubId, slug: team.clubId,
            name: clubNameBySlug.get(team.clubId) ?? team.name.replace(/\s+[أب]$/, ""),
            nameEn: null, governorateId: null, city: null, description: null,
            logoUrl: null, importBatch: 2,
        };
        clubsBySlug.set(club.slug, club);
        clubs.push(club);
    }
}

// Batch-1 competition aliases as they appear in stage-page titles.
const ALIASES = [
    ["premier-men", ["دوري المرتبط رجال"]],
    ["premier-women", ["دوري المرتبط سيدات", "دوري المرتبط - سيدات"]],
    ["premier-b-men", ["دوري الممتاز ب رجال", "الدوري الممتاز ب رجال", "الممتاز (ب) رجال", "الدوري الممتاز (ب) رجال"]],
    ["premier-b-women", ["الدوري الممتاز ب سيدات", "الممتاز (ب) سيدات", "الدوري الممتاز (ب) سيدات"]],
    ["first-men", ["الدرجة الأولى رجال"]],
    ["first-women", ["الدرجة الأولى سيدات"]],
    ["men-senior", ["منطقة القاهرة الممتاز رجال"]],
    ["super-cup", ["كأس السوبر المصري", "كأس السوبر", "السوبر المصري رجال"]],
    ["wbla-2026", ["بطولة إفريقيا للأندية لكرة السلة سيدات"]],
];

const REGIONS = [
    "القاهرة", "الجيزة", "الإسكندرية", "الغربية", "بورسعيد", "الدقهلية", "دمياط",
    "الشرقية", "البحيرة", "المنوفية", "القليوبية", "كفر الشيخ", "الفيوم",
    "بني سويف", "المنيا", "أسيوط", "سوهاج", "قنا", "الأقصر", "أسوان",
    "الإسماعيلية", "السويس", "مطروح", "شمال سيناء", "جنوب سيناء",
    "البحر الأحمر", "الوادي الجديد",
];
const governorates = new Map();
function governorateFor(compName) {
    const region = REGIONS.find((name) => compName.includes(`منطقة ${name}`) || compName.includes(`${name} `));
    if (!region) return null;
    const id = `gov-${hash8(region)}`;
    if (!governorates.has(id)) governorates.set(id, { id, slug: id, name: region });
    return id;
}

function inferCompetition(compName) {
    const normalized = normalizeName(compName);
    for (const [slug, names] of ALIASES) {
        if (names.some((name) => normalized === normalizeName(name) || normalized.startsWith(`${normalizeName(name)} `))) {
            return competitions.find((c) => c.slug === slug);
        }
    }
    const existing = competitions.find((c) => normalizeName(c.name) === normalized);
    if (existing) return existing;
    const age = compName.match(/تحت\s*(\d{1,2})/);
    const female = /(بنات|سيدات|ناشئات|آنسات|إناث|طالبات)/.test(compName);
    const governorateId = governorateFor(compName);
    const competition = {
        id: `comp-src-${hash8(normalized)}`,
        slug: `src-${hash8(normalized)}`,
        name: compName,
        nameEn: null,
        gender: female ? "female" : "male",
        scope: governorateId ? "regional" : "national",
        ageGroup: age ? { code: `u${age[1]}`, label: `تحت ${age[1]} سنة` } : null,
        governorateId,
        logoUrl: null,
        description: null,
    };
    competitions.push(competition);
    return competition;
}

function ensureSeason(competition, label) {
    const id = competition.id.startsWith("comp-src-")
        ? `season-src-${hash8(`${competition.id}|${label}`)}`
        : `season-${competition.slug}-${label.replace("/", "-")}`;
    let season = seasons.find((s) => s.id === id);
    if (!season) {
        season = { id, competitionId: competition.id, label, startDate: null, endDate: null, isCurrent: true };
        seasons.push(season);
    }
    return season;
}

function ensureClub(href, fallbackName) {
    const slug = slugFromHref(href);
    if (!slug?.startsWith("club-")) return null;
    if (!clubsBySlug.has(slug)) {
        const club = {
            id: slug,
            slug,
            name: clubNameBySlug.get(slug) ?? fallbackName.replace(/\s+[أب]$/, ""),
            nameEn: null,
            governorateId: null,
            city: null,
            description: null,
            logoUrl: null,
            importBatch: 2,
        };
        clubsBySlug.set(slug, club);
        clubs.push(club);
    }
    return clubsBySlug.get(slug);
}

// Teams stay keyed per competition by normalized name (batch-1 convention).
const teamByCompAndName = new Map();
const teamByCompAndHref = new Map();
for (const team of teams) {
    const compSlug = team.id.includes("--") ? team.id.split("--")[0] : null;
    if (compSlug) {
        teamByCompAndName.set(`${compSlug}|${normalizeName(team.name)}`, team);
        teamByCompAndHref.set(`${compSlug}|${team.slug}`, team);
        for (const alias of sourceRefs.teamAliases[team.id] ?? []) {
            teamByCompAndHref.set(`${compSlug}|${alias}`, team);
        }
    }
}
function ensureTeam(competition, ref) {
    const key = `${competition.slug}|${normalizeName(ref.name)}`;
    const hrefSlug0 = slugFromHref(ref.href);
    let team =
        teamByCompAndName.get(key) ??
        (hrefSlug0 ? teamByCompAndHref.get(`${competition.slug}|${hrefSlug0}`) : undefined);
    if (team) teamByCompAndName.set(key, team);
    if (!team) {
        const hrefSlug = slugFromHref(ref.href);
        const club = ensureClub(ref.clubHref ?? ref.href, ref.name);
        const squad = ref.name.match(/\s([أب])$/)?.[1] ?? ref.name.match(/\(([أب])\)$/)?.[1] ?? null;
        team = {
            id: `${competition.slug}--${hrefSlug ?? hash8(normalizeName(ref.name))}`,
            slug: hrefSlug ?? `${competition.slug}-${hash8(normalizeName(ref.name))}`,
            name: ref.name,
            nameEn: null,
            shortName: null,
            clubId: club?.id ?? null,
            country: null,
            squadLabel: squad,
            logoUrl: null,
            importBatch: 2,
        };
        // Same href slug can repeat across competitions; keep ids unique.
        if (teams.some((t) => t.id === team.id)) team.id = `${team.id}-${hash8(key)}`;
        teams.push(team);
        teamByCompAndName.set(key, team);
        if (hrefSlug) teamByCompAndHref.set(`${competition.slug}|${hrefSlug}`, team);
    } else if (!team.clubId && (ref.clubHref || ref.href?.includes("club-"))) {
        team.clubId = ensureClub(ref.clubHref ?? ref.href, ref.name)?.id ?? null;
    }
    const alias = slugFromHref(ref.href);
    if (alias && alias !== team.slug) {
        sourceRefs.teamAliases[team.id] = [...new Set([...(sourceRefs.teamAliases[team.id] ?? []), alias])];
    }
    return team;
}

function numericRow(row, header) {
    const numbers = row.cells.map((cell) => {
        const value = Number(cell.replace(/[^\d-]/g, ""));
        return Number.isFinite(value) && cell.trim() !== "" ? value : null;
    });
    const byHeader = (...names) => {
        const index = header.findIndex((cell) => names.some((name) => cell.trim().startsWith(name)));
        return index >= 0 ? numbers[index] : null;
    };
    return {
        rank: numbers[0],
        teamName: row.teamLink?.text ?? row.cells[1] ?? "",
        teamHref: row.teamLink?.href ?? null,
        clubHref: row.clubLink?.href ?? null,
        played: byHeader("لعب"),
        won: byHeader("فوز", "فاز"),
        lost: byHeader("خسارة", "خسر"),
        scored: byHeader("له"),
        conceded: byHeader("عليه"),
        diff: byHeader("الفارق"),
        points: byHeader("النقاط", "نقاط"),
    };
}

function stageType(stageName, groupCount) {
    if (/ذهاب وإياب|ذهاب وعودة/.test(stageName)) return "two_legged";
    if (/تحديد مراكز|المراكز/.test(stageName)) return "placement";
    if (/فاصلة|فاصل/.test(stageName)) return "deciding_match";
    if (/نهائي|نصف|ربع|خروج|كأس/.test(stageName)) return "knockout";
    return groupCount > 1 ? "group_stage" : "league";
}

function matchStatus(card) {
    const text = `${card.statusText} ${card.noteText}`;
    const finished = card.homeScore !== null && card.awayScore !== null;
    if (/استئناف|تظلم/.test(text)) return "appeal_pending";
    if (/مؤجل|تأجل|تأجيل/.test(text)) return "postponed";
    if (finished && /اعتبار|منح|قرار/.test(text)) return "awarded";
    if (finished && /انسحاب/.test(text)) return "forfeit";
    if (finished && Math.min(card.homeScore, card.awayScore) === 0 && Math.max(card.homeScore, card.awayScore) === 20) {
        return "forfeit";
    }
    return finished ? "finished" : "scheduled";
}

function startsAt(card) {
    const date = card.date ?? "2026-01-01";
    if (!card.timeText) return `${date}T00:00:00+02:00`;
    const [time, suffix] = card.timeText.split(/\s+/);
    let [hour, minute] = time.split(":").map(Number);
    if (suffix === "م" && hour < 12) hour += 12;
    if (suffix === "ص" && hour === 12) hour = 0;
    return `${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+02:00`;
}

// --- Stage URL list from the sitemaps (cached after batch 1). ---
const onlyArg = process.argv.find((arg) => arg.startsWith("--only="))?.slice(7).split(",");
const stagePaths = new Set();
for (const sitemap of ["/sitemap-pages.xml", "/sitemap-players.xml"]) {
    const xml = await fetchPage(sitemap);
    for (const match of xml.matchAll(/<loc>https:\/\/egybasketball\.com(\/p\/st-\d+\.html)<\/loc>/g)) {
        stagePaths.add(match[1]);
    }
}
let paths = [...stagePaths].sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
if (onlyArg) paths = paths.filter((path) => onlyArg.includes(path.split("/").at(-1).replace(".html", "")));
console.log(`Stage pages to extract: ${paths.length}`);

const stageExtracts = [];
const unparsed = [];
const matchKeys = new Map(); // dedupe key -> match
for (const match of matches) {
    const href = match.sourceUrl?.match(/\/(m-\d+)\.html/)?.[1];
    if (href) matchKeys.set(`href|${href}`, match);
}
let addedMatches = 0;
let duplicateMatches = 0;
let filledMatches = 0;
const stageOrderBySeason = new Map();

for (const [index, path] of paths.entries()) {
    const stSlug = path.split("/").at(-1).replace(".html", "");
    let html;
    try {
        html = await fetchPage(path);
    } catch (error) {
        if (!String(error.message).startsWith("HTTP 404")) throw error; // 429/403 still stop the run
        unparsed.push({ path, title: "", heading: "", reason: "الصفحة في الـsitemap لكنها ترجع 404 وقت الاستخراج" });
        continue;
    }
    const title = pageTitle(html);
    const heading = firstHeading(html) || stripTags(html.match(/<h2[^>]*class="pt"[^>]*>(.*?)<\/h2>/s)?.[1] ?? "");
    // Title: "<stage> | <competition> 2026/2027"; heading: "<competition>: <stage>".
    const seasonLabel = title.match(/(\d{4}\/\d{4})/)?.[1] ?? "2026/2027";
    let stageName = title.split("|")[0]?.trim() ?? "";
    let compName = (title.split("|")[1] ?? "").replace(/\d{4}\/\d{4}.*$/, "").trim();
    if (heading.includes(":")) {
        const [headComp, ...rest] = heading.split(":");
        if (!compName) compName = headComp.trim();
        if (!stageName) stageName = rest.join(":").trim();
    }
    const tables = standingsTables(html);
    const cards = matchCards(html);
    if (!compName || !stageName) {
        unparsed.push({ path, title, heading, reason: "تعذر فصل اسم البطولة/المرحلة من العنوان" });
        continue;
    }
    if (tables.length === 0 && cards.length === 0) {
        unparsed.push({ path, title, heading, reason: "لا كروت مباريات ولا جداول ترتيب بصيغة معروفة" });
    }

    const competition = inferCompetition(compName);
    const season = ensureSeason(competition, seasonLabel);
    const order = (stageOrderBySeason.get(season.id) ?? 0) + 1;
    stageOrderBySeason.set(season.id, order);
    const stageId = `stage-${stSlug}`;
    const type = stageType(stageName, tables.length);
    stages.push({
        id: stageId,
        seasonId: season.id,
        name: stageName,
        type,
        order,
        scoringRules: SCORING,
        tieBreakers: TIE_BREAKERS,
        linkedStageId: null,
        sourcePath: path,
    });

    // Groups from published tables, in document order; one default group
    // when the stage publishes no table.
    const groupDefs = tables.length
        ? tables.map((table, i) => ({
              id: `group-${stSlug}-${i + 1}`,
              name: table.heading || `المجموعة ${i + 1}`,
              index: table.index,
              table,
          }))
        : [{ id: `group-${stSlug}-main`, name: "المجموعة الرئيسية", index: -1, table: null }];
    const isBatch1 = batch1CompetitionSlugs.has(competition.slug);
    for (const [i, def] of groupDefs.entries()) {
        const played = def.table
            ? def.table.rows.map((row) => numericRow(row, def.table.header).played).filter((v) => v !== null)
            : [];
        groups.push({
            id: def.id,
            stageId,
            name: def.name,
            order: i + 1,
            zones: [],
            isProvisional: new Set(played).size > 1,
            notes: def.table ? [] : ["لا يوجد جدول ترتيب منشور على صفحة المرحلة وقت الاستخراج."],
            sourcePath: path,
            sourceGroupHref: def.table?.headingHref ?? null,
        });
        if (def.table) {
            publishedStandings.push({
                competitionSlug: competition.slug,
                sourcePath: path,
                stageName,
                groupId: def.id,
                heading: `${compName} — ${stageName} — ${def.name}`,
                header: def.table.header,
                rows: def.table.rows.map((row) => numericRow(row, def.table.header)),
            });
            for (const row of def.table.rows) {
                const parsed = numericRow(row, def.table.header);
                if (!parsed.teamName) continue;
                const team = ensureTeam(competition, {
                    href: parsed.teamHref,
                    name: parsed.teamName,
                    clubHref: parsed.clubHref,
                });
                if (!participations.some((p) => p.groupId === def.id && p.teamId === team.id)) {
                    participations.push({ id: `part-${def.id}-${team.id}`, groupId: def.id, teamId: team.id });
                }
            }
        }
    }
    const groupForCard = (card) => {
        let current = groupDefs[0];
        for (const def of groupDefs) if (card.index > def.index) current = def;
        return current;
    };

    let stageAdded = 0;
    for (const card of cards) {
        const home = ensureTeam(competition, card.home);
        const away = ensureTeam(competition, card.away);
        if (home.id === away.id) continue;
        const status = matchStatus(card);
        const hrefSlug = slugFromHref(card.matchHref);
        const key = hrefSlug
            ? `href|${hrefSlug}`
            : `key|${competition.slug}|${card.date}|${normalizeName(card.home.name)}|${normalizeName(card.away.name)}|${card.homeScore}|${card.awayScore}`;
        // Senior completion: league/group matches between two teams of the
        // same batch-1 group belong to that group, so computed tables cover
        // the published ones. Playoff stages keep their own groups.
        let groupId = groupForCard(card).id;
        if (isBatch1 && (type === "league" || type === "group_stage")) {
            const homeGroups = participations
                .filter((p) => p.teamId === home.id && !p.groupId.startsWith("group-st-"))
                .map((p) => p.groupId);
            const shared = participations.find(
                (p) => p.teamId === away.id && homeGroups.includes(p.groupId),
            );
            if (shared) groupId = shared.groupId;
        }
        let existing = matchKeys.get(key);
        if (
            existing &&
            normalizeName(teams.find((t) => t.id === existing.homeTeamId)?.name ?? "") !==
                normalizeName(card.home.name) &&
            normalizeName(teams.find((t) => t.id === existing.awayTeamId)?.name ?? "") !==
                normalizeName(card.away.name)
        ) {
            // The source reuses some data-mu hrefs for unrelated matches
            // (same score, different teams): keep both, document the clash.
            sourceRefs.matchConflicts.push({
                key,
                sourcePath: path,
                existing: {
                    id: existing.id,
                    home: teams.find((t) => t.id === existing.homeTeamId)?.name,
                    away: teams.find((t) => t.id === existing.awayTeamId)?.name,
                    homeScore: existing.homeScore,
                    awayScore: existing.awayScore,
                    sourceUrl: existing.sourceUrl,
                },
                stageCard: {
                    home: card.home.name,
                    away: card.away.name,
                    homeScore: card.homeScore,
                    awayScore: card.awayScore,
                    date: card.date,
                },
            });
            existing = null;
        }
        if (existing) {
            duplicateMatches += 1;
            // Batch 1 often recorded the fixture without a score; the stage
            // card completing it is a fill, not a conflict.
            if (existing.homeScore === null && card.homeScore !== null) {
                existing.homeScore = card.homeScore;
                existing.awayScore = card.awayScore;
                existing.status = status;
                existing.groupId = groupId;
                existing.sourceStagePath = path;
                existing.forfeitedByTeamId =
                    status === "forfeit" ? (card.homeScore === 0 ? home.id : away.id) : null;
                filledMatches += 1;
                continue;
            }
            if (
                existing.homeScore !== card.homeScore ||
                existing.awayScore !== card.awayScore ||
                normalizeName(teams.find((t) => t.id === existing.homeTeamId)?.name ?? "") !==
                    normalizeName(card.home.name)
            ) {
                sourceRefs.matchConflicts.push({
                    key,
                    sourcePath: path,
                    existing: {
                        id: existing.id,
                        home: teams.find((t) => t.id === existing.homeTeamId)?.name,
                        away: teams.find((t) => t.id === existing.awayTeamId)?.name,
                        homeScore: existing.homeScore,
                        awayScore: existing.awayScore,
                        sourceUrl: existing.sourceUrl,
                    },
                    stageCard: {
                        home: card.home.name,
                        away: card.away.name,
                        homeScore: card.homeScore,
                        awayScore: card.awayScore,
                        date: card.date,
                    },
                });
            }
            continue;
        }
        if (!participations.some((p) => p.groupId === groupId && p.teamId === home.id)) {
            participations.push({ id: `part-${groupId}-${home.id}`, groupId, teamId: home.id });
        }
        if (!participations.some((p) => p.groupId === groupId && p.teamId === away.id)) {
            participations.push({ id: `part-${groupId}-${away.id}`, groupId, teamId: away.id });
        }
        const match = {
            id: matches.some((m) => m.id === `match-${stSlug}-${hrefSlug}`)
                ? `match-${stSlug}-${hrefSlug}-${addedMatches + 1}`
                : `match-${stSlug}-${hrefSlug ?? addedMatches + 1}`,
            groupId,
            round: null,
            homeTeamId: home.id,
            awayTeamId: away.id,
            venueId: null,
            startsAt: startsAt(card),
            status,
            statusNote:
                card.statusText && card.statusText !== "انتهت"
                    ? card.statusText
                    : /(مؤجل|استئناف|انسحاب|اعتبار)/.test(card.noteText)
                      ? card.noteText
                      : null,
            homeScore: card.homeScore,
            awayScore: card.awayScore,
            quarterScores: null,
            period: null,
            postponedTo: null,
            forfeitedByTeamId:
                status === "forfeit" ? (card.homeScore === 0 ? home.id : away.id) : null,
            sourceName: "Egy Basketball",
            sourceUrl: hrefSlug ? `${BASE}/p/${hrefSlug}.html` : `${BASE}${path}`,
            sourceStagePath: path,
            venueName: card.venueText && card.venueText !== "يُعلن لاحقاً" ? card.venueText : null,
            updatedAt: new Date().toISOString(),
        };
        matches.push(match);
        matchKeys.set(key, match);
        addedMatches += 1;
        stageAdded += 1;
    }

    stageExtracts.push({
        path,
        competition: compName,
        competitionSlug: competition.slug,
        stage: stageName,
        type,
        groups: groupDefs.length,
        tables: tables.length,
        cards: cards.length,
        scoredCards: cards.filter((c) => c.homeScore !== null).length,
        addedMatches: stageAdded,
        otherStageLinks: linksIn(html).filter((l) => /^st-\d+\.html$/.test(l.href)).length,
    });
    if ((index + 1) % 25 === 0) console.log(`  ${index + 1}/${paths.length} stages, ${addedMatches} matches added`);
}

const meta = read("meta.json");
meta.batch = 2;
meta.extractedAt = new Date().toISOString();
meta.counts = {
    competitions: competitions.length,
    seasons: seasons.length,
    stages: stages.length,
    groups: groups.length,
    teams: teams.length,
    clubs: clubs.length,
    clubIndex: clubIndex.length,
    participations: participations.length,
    matches: matches.length,
    publishedTables: publishedStandings.length,
    news: meta.counts.news,
};
meta.batch2 = {
    stagePages: paths.length,
    stagesExtracted: stageExtracts.length,
    unparsedPages: unparsed.length,
    addedMatches,
    duplicateMatches,
    filledMatches,
    matchConflicts: sourceRefs.matchConflicts.length,
    requests: { ...fetchStats },
};
meta.assumptions = [
    ...meta.assumptions.filter((a) => !a.startsWith("Batch 2")),
    "Batch 2: stage-page competitions are keyed by normalized Arabic name; gender/age/scope/governorate are inferred from the competition name.",
    "Batch 2: a 20-0 score or an explicit انسحاب note is recorded as forfeit; استئناف/تظلم as appeal_pending; اعتبار/قرار as awarded; مؤجل as postponed.",
    "Batch 2: senior league/group matches between teams of the same batch-1 group are merged into that group; other stages keep their own groups.",
];

writeJson(join(IMPORTED_DIR, "competitions.json"), competitions);
writeJson(join(IMPORTED_DIR, "seasons.json"), seasons);
writeJson(join(IMPORTED_DIR, "stages.json"), stages);
writeJson(join(IMPORTED_DIR, "groups.json"), groups);
writeJson(join(IMPORTED_DIR, "teams.json"), teams);
writeJson(join(IMPORTED_DIR, "clubs.json"), clubs);
writeJson(join(IMPORTED_DIR, "governorates.json"), [...governorates.values()]);
writeJson(join(IMPORTED_DIR, "participations.json"), participations);
writeJson(join(IMPORTED_DIR, "matches.json"), matches);
writeJson(join(IMPORTED_DIR, "published-standings.json"), publishedStandings);
writeJson(join(IMPORTED_DIR, "stage-extracts.json"), { stages: stageExtracts, unparsed });
writeJson(join(IMPORTED_DIR, "source-refs.json"), sourceRefs);
writeJson(join(IMPORTED_DIR, "meta.json"), meta);

console.log(
    `\nBatch 2: ${stageExtracts.length}/${paths.length} stages, +${addedMatches} matches ` +
        `(${duplicateMatches} duplicates skipped, ${filledMatches} fixtures completed, ${sourceRefs.matchConflicts.length} conflicts), ` +
        `${unparsed.length} unparsed pages`,
);
console.log(
    `Totals: ${competitions.length} competitions, ${stages.length} stages, ${groups.length} groups, ` +
        `${teams.length} teams, ${clubs.length} clubs, ${matches.length} matches, ${publishedStandings.length} published tables`,
);
console.log(`Requests: ${fetchStats.network} network, ${fetchStats.cache} cache`);
