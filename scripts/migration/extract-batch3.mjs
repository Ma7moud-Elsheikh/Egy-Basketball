// Phase 2, batch 3: senior-match completion + category/zone pages + clubs.
//
// Sources (all public Arabic pages, polite + cached via lib.mjs):
// 1. /p/results.html senior result tables (header-mapped columns).
// 2. Senior team pages (t-*) of batch-1 competitions: detailed results
//    table + the club-page link. NOTE: the client only records detailed
//    results for recent rounds; published tables cover more matches than
//    any detailed source on the site (documented, not invented around).
// 3. Arabic match pages (m-*) not already referenced by extracted matches.
// 4. Category pages c-u* and zone pages s-* (cards + published tables).
// 5. All 424 Arabic club pages: identity unification, English name,
//    location/governorate when published, and team linking by slug/alias.
//    Uncertain identity merges are recorded as candidates, never executed.
//
// Idempotent: batch-3 records (ids containing "-b3-", importBatch 3) are
// stripped and rebuilt; club fields filled here are reset first.
// Usage: node scripts/migration/extract-batch3.mjs [--refresh]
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
    metaDescription,
    normalizeName,
    pageTitle,
    parseArabicDate,
    standingsTables,
    stripTags,
    writeJson,
} from "./lib.mjs";

const SCORING = { winPoints: 2, lossPoints: 1, forfeitPoints: 0, awardedWinPoints: 2, awardedLossPoints: 1 };
const TIE_BREAKERS = ["league_points", "head_to_head", "wins", "score_diff", "scored", "name"];
const read = (name) => JSON.parse(readFileSync(join(IMPORTED_DIR, name), "utf8"));
const slugFromHref = (href) => (href ? href.split("/").at(-1).replace(/\.html$/, "") : null);
const hash8 = (text) => createHash("sha1").update(text).digest("hex").slice(0, 8);
const SENIOR_SLUGS = [
    "premier-men", "premier-women", "premier-b-men", "premier-b-women",
    "first-men", "first-women", "men-senior", "super-cup", "wbla-2026",
];

// --- Load and strip previous batch-3 records (idempotent). ---
const competitions = read("competitions.json").filter((c) => !c.id.startsWith("comp-b3-"));
const seasons = read("seasons.json").filter((s) => !s.id.startsWith("season-b3-"));
const stages = read("stages.json").filter((s) => !s.id.startsWith("stage-b3-"));
const groups = read("groups.json").filter((g) => !g.id.startsWith("group-b3-"));
const participations = read("participations.json").filter((p) => !p.id.startsWith("part-b3-"));
const matches = read("matches.json").filter((m) => !m.id.startsWith("match-b3-"));
const publishedStandings = read("published-standings.json").filter(
    (t) => !/^\/p\/(c-u|s-)[^/]*\.html$/.test(t.sourcePath ?? ""),
);
const teams = read("teams.json").filter((t) => t.importBatch !== 3);
const clubs = read("clubs.json").filter((c) => c.importBatch !== 3);
const governorates = read("governorates.json");
const clubIndex = read("club-index.json");
const sourceRefs = read("source-refs.json");
sourceRefs.teamAliases ??= {};
sourceRefs.matchConflicts = (sourceRefs.matchConflicts ?? []).filter((c) => c.batch !== 3);
// Revert team->club links a previous batch-3 run added.
for (const link of sourceRefs.batch3TeamClubLinks ?? []) {
    const team = teams.find((t) => t.id === link.teamId);
    if (team && team.clubId === link.clubId) team.clubId = null;
}
sourceRefs.batch3TeamClubLinks = [];
// Club descriptive fields were null before batch 3; reset for a clean rebuild.
for (const club of clubs) {
    club.nameEn = null;
    club.governorateId = null;
    club.city = null;
    club.description = null;
    delete club.sourcePath;
    delete club.alternateNames;
}
const clubNameBySlug = new Map(clubIndex.map((c) => [c.slug, c.name]));
const clubsBySlug = new Map(clubs.map((c) => [c.slug, c]));
const compBySlug = new Map(competitions.map((c) => [c.slug, c]));
const teamById = new Map(teams.map((t) => [t.id, t]));
const groupById = new Map(groups.map((g) => [g.id, g]));
const stageById = new Map(stages.map((s) => [s.id, s]));
const seasonById = new Map(seasons.map((s) => [s.id, s]));
const compOfGroup = (group) => {
    const stage = stageById.get(group?.stageId);
    const season = seasonById.get(stage?.seasonId);
    return competitions.find((c) => c.id === season?.competitionId) ?? null;
};

const stats = {
    resultsPageRows: 0, seniorTeamPages: 0, seniorTeamRows: 0,
    unknownMatchPages: 0, categoryZonePages: 0, clubPages: 0,
    addedMatches: 0, duplicateMatches: 0, filledMatches: 0,
    addedTeams: 0, addedClubs: 0, linkedTeamsToClubs: 0,
    unlinkedClubTeamSlugs: 0, conflicts: 0,
};
const unparsed = [];
const conflicts = [];
function addConflict(entry) {
    conflicts.push({ batch: 3, ...entry });
    sourceRefs.matchConflicts.push({ batch: 3, ...entry });
    stats.conflicts += 1;
}

// --- Team/club resolution (same conventions as batches 1-2). ---
function ensureClub(href, fallbackName) {
    const slug = slugFromHref(href);
    if (!slug?.startsWith("club-")) return null;
    if (!clubsBySlug.has(slug)) {
        const club = {
            id: slug, slug,
            name: clubNameBySlug.get(slug) ?? fallbackName.replace(/\s+[أب]$/, ""),
            nameEn: null, governorateId: null, city: null, description: null,
            logoUrl: null, importBatch: 3,
        };
        clubsBySlug.set(slug, club);
        clubs.push(club);
        stats.addedClubs += 1;
    }
    return clubsBySlug.get(slug);
}
const teamByCompAndName = new Map();
const teamByCompAndHref = new Map();
const teamsBySlugOrAlias = new Map();
function indexTeam(team) {
    teamById.set(team.id, team);
    const compSlug = team.id.includes("--") ? team.id.split("--")[0] : null;
    if (compSlug) {
        teamByCompAndName.set(`${compSlug}|${normalizeName(team.name)}`, team);
        teamByCompAndHref.set(`${compSlug}|${team.slug}`, team);
        for (const alias of sourceRefs.teamAliases[team.id] ?? []) {
            teamByCompAndHref.set(`${compSlug}|${alias}`, team);
        }
    }
    for (const slug of [team.slug, ...(sourceRefs.teamAliases[team.id] ?? [])]) {
        if (!teamsBySlugOrAlias.has(slug)) teamsBySlugOrAlias.set(slug, []);
        if (!teamsBySlugOrAlias.get(slug).includes(team)) teamsBySlugOrAlias.get(slug).push(team);
    }
}
for (const team of teams) indexTeam(team);

function ensureTeam(competition, ref) {
    const key = `${competition.slug}|${normalizeName(ref.name)}`;
    const hrefSlug = slugFromHref(ref.href);
    let team =
        teamByCompAndName.get(key) ??
        (hrefSlug ? teamByCompAndHref.get(`${competition.slug}|${hrefSlug}`) : undefined);
    if (!team && hrefSlug) {
        // Same source team page already known under another competition key:
        // only reuse when the name also matches (identity, not just slug).
        team = (teamsBySlugOrAlias.get(hrefSlug) ?? []).find(
            (candidate) => normalizeName(candidate.name) === normalizeName(ref.name),
        );
    }
    if (!team) {
        const club = ensureClub(ref.clubHref ?? ref.href, ref.name);
        const squad = ref.name.match(/\s([أب])$/)?.[1] ?? ref.name.match(/\(([أب])\)$/)?.[1] ?? null;
        team = {
            id: `${competition.slug}--${hrefSlug ?? hash8(normalizeName(ref.name))}`,
            slug: hrefSlug ?? `${competition.slug}-${hash8(normalizeName(ref.name))}`,
            name: ref.name, nameEn: null, shortName: null,
            clubId: club?.id ?? null, country: null, squadLabel: squad,
            logoUrl: null, importBatch: 3,
        };
        if (teamById.has(team.id)) team.id = `${team.id}-${hash8(key)}`;
        teams.push(team);
        stats.addedTeams += 1;
        indexTeam(team);
    } else {
        teamByCompAndName.set(key, team);
        if (!team.clubId && (ref.clubHref || ref.href?.includes("club-"))) {
            const club = ensureClub(ref.clubHref ?? ref.href, ref.name);
            if (club) linkTeamToClub(team, club);
        }
    }
    if (hrefSlug && hrefSlug !== team.slug) {
        sourceRefs.teamAliases[team.id] = [...new Set([...(sourceRefs.teamAliases[team.id] ?? []), hrefSlug])];
        if (!teamsBySlugOrAlias.has(hrefSlug)) teamsBySlugOrAlias.set(hrefSlug, []);
        if (!teamsBySlugOrAlias.get(hrefSlug).includes(team)) teamsBySlugOrAlias.get(hrefSlug).push(team);
        teamByCompAndHref.set(`${competition.slug}|${hrefSlug}`, team);
    }
    return team;
}
function linkTeamToClub(team, club) {
    if (team.clubId === club.id) return true;
    if (team.clubId) return false; // conflict handled by caller
    team.clubId = club.id;
    sourceRefs.batch3TeamClubLinks.push({ teamId: team.id, clubId: club.id });
    stats.linkedTeamsToClubs += 1;
    return true;
}
function ensureParticipation(groupId, teamId) {
    if (!participations.some((p) => p.groupId === groupId && p.teamId === teamId)) {
        participations.push({ id: `part-b3-${groupId}-${teamId}`, groupId, teamId });
    }
}

// --- Match dedupe: unordered pair + oriented scores + date; m- href is
// only a hint because the source reuses some hrefs for other matches. ---
function matchKey(homeName, awayName, homeScore, awayScore, date) {
    const home = normalizeName(homeName);
    const away = normalizeName(awayName);
    const [first, second] = home < away ? [[home, homeScore], [away, awayScore]] : [[away, awayScore], [home, homeScore]];
    return `${first[0]}|${second[0]}|${first[1]}|${second[1]}|${date ?? ""}`;
}
const matchIndex = new Map();
function indexMatch(match) {
    const home = teamById.get(match.homeTeamId);
    const away = teamById.get(match.awayTeamId);
    if (!home || !away) return;
    const key = matchKey(home.name, away.name, match.homeScore, match.awayScore, match.startsAt?.slice(0, 10));
    if (!matchIndex.has(key)) matchIndex.set(key, []);
    matchIndex.get(key).push(match);
    // Date-less variant: some sources publish the same result without a date.
    const noDate = matchKey(home.name, away.name, match.homeScore, match.awayScore, null);
    if (!matchIndex.has(noDate)) matchIndex.set(noDate, []);
    matchIndex.get(noDate).push(match);
}
for (const match of matches) indexMatch(match);

function statusOf(homeScore, awayScore, text = "") {
    const finished = homeScore !== null && awayScore !== null;
    if (/استئناف|تظلم/.test(text)) return "appeal_pending";
    if (/مؤجل|تأجل|تأجيل/.test(text)) return "postponed";
    if (finished && /اعتبار|منح|قرار/.test(text)) return "awarded";
    if (finished && /انسحاب/.test(text)) return "forfeit";
    if (finished && Math.min(homeScore, awayScore) === 0 && Math.max(homeScore, awayScore) === 20) return "forfeit";
    return finished ? "finished" : "scheduled";
}

let matchCounter = 0;
function addMatch({ competition, groupId, homeRef, awayRef, homeScore, awayScore, date, timeText, statusText, noteText, sourcePath, sourceUrl, venueName }) {
    const home = ensureTeam(competition, homeRef);
    const away = ensureTeam(competition, awayRef);
    if (home.id === away.id) return null;
    const status = statusOf(homeScore, awayScore, `${statusText ?? ""} ${noteText ?? ""}`);
    const key = matchKey(home.name, away.name, homeScore, awayScore, date);
    const noDateKey = matchKey(home.name, away.name, homeScore, awayScore, null);
    const datedCandidates = [...new Map((matchIndex.get(key) ?? []).map((m) => [m.id, m])).values()];
    const noDateCandidates = [...new Map((matchIndex.get(noDateKey) ?? []).map((m) => [m.id, m])).values()];
    // Prefer a candidate in the same competition. An exact pair+score+date
    // hit in another container is still the same match (category pages
    // aggregate the regional competitions), except scheduled fixtures where
    // the same pair can legitimately meet in two competitions.
    const existing = datedCandidates.find((m) => compOfGroup(groupById.get(m.groupId))?.id === competition.id)
        ?? (date ? datedCandidates[0] : undefined)
        ?? (homeScore !== null && !date && noDateCandidates.length >= 1 ? noDateCandidates[0] : undefined);
    // Same pair, same date, same two scores attached to opposite teams:
    // the sources disagree on orientation/result — document, do not double.
    if (!existing && homeScore !== null && date) {
        const flipped = matchIndex.get(matchKey(home.name, away.name, awayScore, homeScore, date)) ?? [];
        const clash = flipped.find((m) => compOfGroup(groupById.get(m.groupId))?.id === competition.id);
        if (clash && homeScore !== awayScore) {
            addConflict({
                key: `orientation|${competition.slug}|${date}|${normalizeName(home.name)}|${normalizeName(away.name)}`,
                sourcePath,
                existing: {
                    id: clash.id,
                    home: teamById.get(clash.homeTeamId)?.name,
                    away: teamById.get(clash.awayTeamId)?.name,
                    homeScore: clash.homeScore, awayScore: clash.awayScore,
                    sourceUrl: clash.sourceUrl,
                },
                stageCard: { home: home.name, away: away.name, homeScore, awayScore, date },
            });
            stats.duplicateMatches += 1;
            return clash;
        }
    }
    if (existing) {
        stats.duplicateMatches += 1;
        if (existing.homeScore === null && homeScore !== null) {
            existing.homeScore = homeScore;
            existing.awayScore = awayScore;
            existing.status = status;
            stats.filledMatches += 1;
        }
        return existing;
    }
    if (!groupId) {
        unparsed.push({ path: sourcePath, reason: `مباراة بلا مجموعة قابلة للتحديد: ${home.name} × ${away.name}` });
        return null;
    }
    ensureParticipation(groupId, home.id);
    ensureParticipation(groupId, away.id);
    let startsAt = `${date ?? "2026-01-01"}T00:00:00+02:00`;
    if (date && timeText) {
        const [time, suffix] = timeText.split(/\s+/);
        let [hour, minute] = time.split(":").map(Number);
        if (suffix === "م" && hour < 12) hour += 12;
        if (suffix === "ص" && hour === 12) hour = 0;
        startsAt = `${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+02:00`;
    }
    matchCounter += 1;
    const match = {
        id: `match-b3-${matchCounter}`,
        groupId, round: null,
        homeTeamId: home.id, awayTeamId: away.id,
        venueId: null, startsAt, status,
        statusNote: statusText && statusText !== "انتهت" ? statusText : null,
        homeScore, awayScore,
        quarterScores: null, period: null, postponedTo: null,
        forfeitedByTeamId: status === "forfeit" ? (homeScore === 0 ? home.id : away.id) : null,
        sourceName: "Egy Basketball",
        sourceUrl: sourceUrl ?? `${BASE}${sourcePath}`,
        sourceStagePath: sourcePath,
        venueName: venueName && venueName !== "يُعلن لاحقاً" ? venueName : null,
        updatedAt: new Date().toISOString(),
    };
    matches.push(match);
    indexMatch(match);
    stats.addedMatches += 1;
    return match;
}

/** Group of a competition containing both teams, else containing one. */
function sharedGroup(competition, homeRef, awayRef) {
    const home = ensureTeam(competition, homeRef);
    const away = ensureTeam(competition, awayRef);
    const groupsOf = (teamId) => participations
        .filter((p) => p.teamId === teamId)
        .map((p) => groupById.get(p.groupId))
        .filter((g) => g && compOfGroup(g)?.id === competition.id);
    const homeGroups = groupsOf(home.id);
    const awayIds = new Set(groupsOf(away.id).map((g) => g.id));
    return homeGroups.find((g) => awayIds.has(g.id))?.id ?? homeGroups[0]?.id ?? groupsOf(away.id)[0]?.id ?? null;
}

// --- Generic header-mapped result tables (الفريق الأول/النتيجة/الثاني). ---
function genericResultTables(html) {
    const tables = [];
    let heading = "";
    for (const token of html.matchAll(/<h([23])[^>]*>(.*?)<\/h\1>|<table[^>]*>.*?<\/table>/gs)) {
        if (token[2] !== undefined) { heading = stripTags(token[2]); continue; }
        const rows = [...token[0].matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((rowMatch) =>
            [...rowMatch[1].matchAll(/<t([dh])[^>]*>(.*?)<\/t\1>/gs)].map((cell) => ({
                text: stripTags(cell[2]), links: linksIn(cell[2]), isHeader: cell[1] === "h",
            })));
        if (rows.length < 2) continue;
        const header = rows[0].map((cell) => cell.text);
        const col = (name) => header.findIndex((cell) => cell.includes(name));
        const homeCol = col("الفريق الأول");
        const scoreCol = col("النتيجة");
        const awayCol = col("الفريق الثاني");
        if (homeCol < 0 || scoreCol < 0 || awayCol < 0) continue;
        const groupCol = col("المجموعة");
        const parsed = [];
        for (const row of rows.slice(1)) {
            if (row.length <= Math.max(homeCol, scoreCol, awayCol)) continue;
            const score = row[scoreCol].text.match(/(\d+)\s*[-–]\s*(\d+)/);
            const homeName = row[homeCol].text;
            const awayName = row[awayCol].text;
            if (!homeName || !awayName) continue;
            parsed.push({
                home: { href: row[homeCol].links[0]?.href ?? null, name: homeName },
                away: { href: row[awayCol].links[0]?.href ?? null, name: awayName },
                homeScore: score ? Number(score[1]) : null,
                awayScore: score ? Number(score[2]) : null,
                groupName: groupCol >= 0 ? row[groupCol].text : null,
                note: row[scoreCol].text.replace(/[\d\s\-–]/g, "").trim() || null,
            });
        }
        if (parsed.length) tables.push({ heading, date: parseArabicDate(heading), rows: parsed });
    }
    return tables;
}

function seniorCompetitionFromHeading(heading) {
    if (/\d{1,2} سنة|ناشئين|ناشئات|شابات|شباب/.test(heading)) return null;
    const text = normalizeName(heading);
    if (/الممتاز ب رجال|الممتاز \(ب\) رجال/.test(heading)) return compBySlug.get("premier-b-men");
    if (/الممتاز \(ب\) سيدات|الممتاز ب سيدات/.test(heading)) return compBySlug.get("premier-b-women");
    if (heading.includes("الدرجة الأولى رجال")) return compBySlug.get("first-men");
    if (heading.includes("الدرجة الأولى سيدات")) return compBySlug.get("first-women");
    if (heading.includes("كأس السوبر")) return compBySlug.get("super-cup");
    if (heading.includes("المرتبط")) {
        if (/16 سنة|تحت 16/.test(heading)) return null; // linked U16 has its own competitions
        return /سيدات/.test(heading) ? compBySlug.get("premier-women") : compBySlug.get("premier-men");
    }
    void text;
    return null;
}
function groupByHeadingName(competition, groupName) {
    if (!groupName) return null;
    const wanted = normalizeName(groupName);
    const candidates = groups.filter((g) => compOfGroup(g)?.id === competition.id && !g.id.startsWith("group-st-"));
    return candidates.find((g) => normalizeName(g.name).includes(wanted))?.id ?? null;
}

// 1) Results page senior tables.
{
    const html = await fetchPage("/p/results.html");
    for (const table of genericResultTables(html)) {
        const competition = seniorCompetitionFromHeading(table.heading);
        if (!competition) continue;
        for (const row of table.rows) {
            stats.resultsPageRows += 1;
            const groupId = groupByHeadingName(competition, row.groupName)
                ?? sharedGroup(competition, row.home, row.away)
                ?? groups.find((g) => compOfGroup(g)?.id === competition.id && g.id.endsWith("-main") && !g.id.startsWith("group-st-"))?.id
                ?? groups.find((g) => compOfGroup(g)?.id === competition.id)?.id
                ?? null;
            addMatch({
                competition, groupId, homeRef: row.home, awayRef: row.away,
                homeScore: row.homeScore, awayScore: row.awayScore,
                date: table.date, statusText: row.note ?? "", noteText: table.heading,
                sourcePath: "/p/results.html",
            });
        }
    }
    console.log(`Results page: ${stats.resultsPageRows} senior rows, +${stats.addedMatches} matches so far`);
}

// 2) Senior team pages: detailed results + club link.
{
    const seniorTeams = teams.filter((team) =>
        SENIOR_SLUGS.some((slug) => team.id.startsWith(`${slug}--`)) && team.slug.startsWith("t-"));
    const bySlug = new Map();
    for (const team of seniorTeams) if (!bySlug.has(team.slug)) bySlug.set(team.slug, team);
    for (const [slug, team] of bySlug) {
        const path = `/p/${slug}.html`;
        let html;
        try { html = await fetchPage(path); } catch (error) {
            if (!/^HTTP (404|500|502|503)/.test(String(error.message))) throw error; // 429/403 still stop
            unparsed.push({ path, reason: "صفحة فريق كبار ترجع 404/5xx وقت الاستخراج" });
            continue;
        }
        stats.seniorTeamPages += 1;
        const competition = compBySlug.get(team.id.split("--")[0]);
        const clubLink = linksIn(html).find((l) => /club-/.test(l.href) && l.text.includes("صفحة النادي"));
        if (clubLink) {
            const club = ensureClub(clubLink.href, team.name);
            if (club && team.clubId && team.clubId !== club.id) {
                addConflict({
                    key: `club-link|${team.id}`, sourcePath: path,
                    existing: { home: team.name, away: team.clubId, homeScore: null, awayScore: null, sourceUrl: null },
                    stageCard: { home: team.name, away: club.id, homeScore: null, awayScore: null, date: null },
                });
            } else if (club) linkTeamToClub(team, club);
        }
        const section = html.slice(html.indexOf("النتائج المسجلة"));
        for (const rowMatch of section.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)) {
            const cells = [...rowMatch[1].matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map((cell) => ({
                text: stripTags(cell[1]), links: linksIn(cell[1]),
            }));
            if (cells.length < 3) continue;
            const score = cells[2].text.match(/(\d+)\s*-\s*(\d+)/);
            const opponent = cells[1].links[0];
            if (!score || !opponent) continue;
            stats.seniorTeamRows += 1;
            const homeRef = { href: `${slug}.html`, name: team.name };
            const awayRef = { href: opponent.href, name: opponent.text };
            addMatch({
                competition,
                groupId: sharedGroup(competition, homeRef, awayRef),
                homeRef, awayRef,
                homeScore: Number(score[1]), awayScore: Number(score[2]),
                date: parseArabicDate(cells[0].text),
                statusText: "", noteText: cells[0].text,
                sourcePath: path,
            });
        }
    }
    console.log(`Senior team pages: ${stats.seniorTeamPages}, detailed rows ${stats.seniorTeamRows}, +${stats.addedMatches} matches so far`);
}

// 3) Unknown Arabic match pages.
{
    const known = new Set(matches.map((m) => m.sourceUrl?.match(/m-(\d+)\.html/)?.[1]).filter(Boolean));
    const xml = await fetchPage("/sitemap-matches.xml");
    const paths = [...xml.matchAll(/<loc>https:\/\/egybasketball\.com(\/p\/m-(\d+)\.html)<\/loc>/g)]
        .filter((m) => !known.has(m[2])).map((m) => m[1]);
    for (const path of paths) {
        let html;
        try { html = await fetchPage(path); } catch (error) {
            if (!/^HTTP (404|500|502|503)/.test(String(error.message))) throw error; // 429/403 still stop
            unparsed.push({ path, reason: "صفحة مباراة في الـsitemap ترجع 404/5xx وقت الاستخراج" });
            continue;
        }
        stats.unknownMatchPages += 1;
        const title = pageTitle(html);
        const scored = title.match(/^(.+?)\s+(\d+)-(\d+)\s+(.+?)(?:\s*\||\s+\d{1,2}\s+\S+\s*$|$)/)
            ?? (() => { const vs = title.match(/^(.+?)\s*×\s*(.+?)(?:\s*\||$)/); return vs ? [vs[0], vs[1], null, null, vs[2]] : null; })();
        const desc = metaDescription(html);
        const date = parseArabicDate(desc) ?? html.match(/"startDate":"(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
        const stageHref = linksIn(html).find((l) => /^st-\d+\.html$/.test(l.href))?.href;
        const stage = stageHref ? stageById.get(`stage-${slugFromHref(stageHref)}`) : null;
        const teamLinks = linksIn(html).filter((l) => l.className.split(" ").includes("tl"));
        if (!scored || !stage || teamLinks.length < 2) {
            unparsed.push({ path, title, reason: "تعذر استخراج النتيجة/المرحلة/الفريقين من صفحة المباراة" });
            continue;
        }
        const competition = compOfGroup(groups.find((g) => g.stageId === stage.id))
            ?? competitions.find((c) => c.id === seasonById.get(stage.seasonId)?.competitionId);
        if (!competition) {
            unparsed.push({ path, title, reason: "مرحلة المباراة غير مربوطة ببطولة معروفة" });
            continue;
        }
        const homeRef = { href: teamLinks[0].href, name: scored[1].trim() };
        const awayRef = { href: teamLinks[1].href, name: scored[4].trim() };
        const stageGroups = groups.filter((g) => g.stageId === stage.id);
        const groupId = sharedGroup(competition, homeRef, awayRef) ?? stageGroups[0]?.id ?? null;
        addMatch({
            competition, groupId, homeRef, awayRef,
            homeScore: scored[2] === null ? null : Number(scored[2]), awayScore: scored[3] === null ? null : Number(scored[3]),
            date, statusText: "", noteText: desc,
            sourcePath: path, sourceUrl: `${BASE}${path}`,
        });
    }
    console.log(`Unknown match pages: ${stats.unknownMatchPages}, +${stats.addedMatches} matches so far`);
}

// 4) Category c-u* and zone s-* pages.
const REGIONS = [
    "القاهرة", "الجيزة", "الإسكندرية", "الغربية", "بورسعيد", "الدقهلية", "دمياط",
    "الشرقية", "البحيرة", "المنوفية", "القليوبية", "كفر الشيخ", "الفيوم",
    "بني سويف", "المنيا", "أسيوط", "سوهاج", "قنا", "الأقصر", "أسوان",
    "الإسماعيلية", "السويس", "مطروح", "شمال سيناء", "جنوب سيناء",
    "البحر الأحمر", "الوادي الجديد",
];
function governorateFor(name) {
    const region = REGIONS.find((r) => name.includes(`منطقة ${r}`) || name.includes(`${r} `) || name.endsWith(r));
    if (!region) return null;
    let gov = governorates.find((g) => g.name === region);
    if (!gov) {
        gov = { id: `gov-${hash8(region)}`, slug: `gov-${hash8(region)}`, name: region };
        governorates.push(gov);
    }
    return gov.id;
}
function inferCompetition(compName) {
    const normalized = normalizeName(compName);
    const existing = competitions.find((c) => normalizeName(c.name) === normalized)
        ?? competitions.find((c) => normalized.startsWith(normalizeName(c.name)) && c.name.length > 8);
    if (existing) return existing;
    const age = compName.match(/تحت\s*(\d{1,2})/);
    const female = /(بنات|سيدات|ناشئات|آنسات|إناث|طالبات|شابات)/.test(compName);
    const governorateId = governorateFor(compName);
    const competition = {
        id: `comp-b3-${hash8(normalized)}`, slug: `b3-${hash8(normalized)}`,
        name: compName, nameEn: null,
        gender: female ? "female" : "male",
        scope: governorateId ? "regional" : "national",
        ageGroup: age ? { code: `u${age[1]}`, label: `تحت ${age[1]} سنة` } : null,
        governorateId, logoUrl: null, description: null,
    };
    competitions.push(competition);
    compBySlug.set(competition.slug, competition);
    return competition;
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
        played: byHeader("لعب"), won: byHeader("فوز", "فاز"), lost: byHeader("خسارة", "خسر"),
        scored: byHeader("له"), conceded: byHeader("عليه"), diff: byHeader("الفارق"),
        points: byHeader("النقاط", "نقاط"),
    };
}
{
    const xml = await fetchPage("/sitemap-pages.xml");
    const paths = [...xml.matchAll(/<loc>https:\/\/egybasketball\.com(\/p\/(?:c-u|s-)[^<]+\.html)<\/loc>/g)]
        .map((m) => m[1]).sort();
    for (const path of paths) {
        let html;
        try { html = await fetchPage(path); } catch (error) {
            if (!/^HTTP (404|500|502|503)/.test(String(error.message))) throw error; // 429/403 still stop
            unparsed.push({ path, reason: "صفحة فئة/منطقة ترجع 404/5xx وقت الاستخراج" });
            continue;
        }
        stats.categoryZonePages += 1;
        const pageSlug = slugFromHref(path);
        const title = pageTitle(html);
        const heading = firstHeading(html);
        const compName = (heading || title.split("|")[0]).replace(/\d{4}\/\d{4}.*$/, "").trim();
        if (!compName) { unparsed.push({ path, title, reason: "لا اسم بطولة" }); continue; }
        const competition = inferCompetition(compName);
        let season = seasons.find((s) => s.competitionId === competition.id && s.isCurrent);
        if (!season) {
            season = {
                id: `season-b3-${hash8(competition.id)}`, competitionId: competition.id,
                label: "2026/2027", startDate: null, endDate: null, isCurrent: true,
            };
            seasons.push(season);
            seasonById.set(season.id, season);
        }
        const tables = standingsTables(html);
        const cards = matchCards(html);
        const stageId = `stage-b3-${pageSlug}`;
        const stage = {
            id: stageId, seasonId: season.id,
            name: compName, type: tables.length > 1 ? "group_stage" : "league",
            order: stages.filter((s) => s.seasonId === season.id).length + 1,
            scoringRules: SCORING, tieBreakers: TIE_BREAKERS,
            linkedStageId: null, sourcePath: path,
        };
        stages.push(stage);
        stageById.set(stageId, stage);
        const groupDefs = tables.length
            ? tables.map((table, i) => ({ id: `group-b3-${pageSlug}-${i + 1}`, name: table.heading || `المجموعة ${i + 1}`, index: table.index, table }))
            : [{ id: `group-b3-${pageSlug}-main`, name: "المجموعة الرئيسية", index: -1, table: null }];
        for (const [i, def] of groupDefs.entries()) {
            const group = {
                id: def.id, stageId, name: def.name, order: i + 1,
                zones: [], isProvisional: false,
                notes: def.table ? [] : ["لا يوجد جدول ترتيب منشور على الصفحة وقت الاستخراج."],
                sourcePath: path, sourceGroupHref: def.table?.headingHref ?? null,
            };
            groups.push(group);
            groupById.set(group.id, group);
            if (def.table) {
                publishedStandings.push({
                    competitionSlug: competition.slug, sourcePath: path,
                    stageName: compName, groupId: def.id,
                    heading: `${compName} — ${def.name}`,
                    header: def.table.header,
                    rows: def.table.rows.map((row) => numericRow(row, def.table.header)),
                });
                for (const row of def.table.rows) {
                    const parsed = numericRow(row, def.table.header);
                    if (!parsed.teamName) continue;
                    const team = ensureTeam(competition, { href: parsed.teamHref, name: parsed.teamName, clubHref: parsed.clubHref });
                    ensureParticipation(def.id, team.id);
                }
            }
        }
        for (const card of cards) {
            let current = groupDefs[0];
            for (const def of groupDefs) if (card.index > def.index) current = def;
            addMatch({
                competition, groupId: current.id,
                homeRef: card.home, awayRef: card.away,
                homeScore: card.homeScore, awayScore: card.awayScore,
                date: card.date, timeText: card.timeText,
                statusText: card.statusText, noteText: card.noteText,
                sourcePath: path,
                sourceUrl: card.matchHref ? `${BASE}/p/${slugFromHref(card.matchHref)}.html` : null,
                venueName: card.venueText,
            });
        }
        for (const table of genericResultTables(html)) {
            for (const row of table.rows) {
                addMatch({
                    competition,
                    groupId: groupByHeadingName(competition, row.groupName) ?? groupDefs[0].id,
                    homeRef: row.home, awayRef: row.away,
                    homeScore: row.homeScore, awayScore: row.awayScore,
                    date: table.date, statusText: row.note ?? "", noteText: table.heading,
                    sourcePath: path,
                });
            }
        }
        if (tables.length === 0 && cards.length === 0) {
            unparsed.push({ path, title, reason: "لا كروت ولا جداول بصيغة معروفة (قد تكون صفحة فهرس/روابط)" });
        }
    }
    console.log(`Category/zone pages: ${stats.categoryZonePages}, +${stats.addedMatches} matches so far`);
}

// 5) Club pages (424 Arabic).
const clubExtracts = [];
{
    const xml = await fetchPage("/sitemap-pages.xml");
    const paths = [...new Set(
        [...xml.matchAll(/<loc>https:\/\/egybasketball\.com(\/p\/club-[^<]+\.html)<\/loc>/g)].map((m) => m[1]),
    )].sort();
    for (const [index, path] of paths.entries()) {
        let html;
        try { html = await fetchPage(path); } catch (error) {
            if (!/^HTTP (404|500|502|503)/.test(String(error.message))) throw error; // 429/403 still stop
            unparsed.push({ path, reason: "صفحة نادي في الـsitemap ترجع 404/5xx وقت الاستخراج" });
            continue;
        }
        stats.clubPages += 1;
        const slug = slugFromHref(path);
        const title = pageTitle(html);
        const heading = firstHeading(html);
        // Heading: "الأهلي كرة سلة — Al Ahly Club" or "كابسي — Capsy".
        const [arabicPart, englishPart] = heading.split("—").map((part) => part?.trim());
        const nameFromTitle = title.match(/^(?:نادي\s+)?(.+?)\s*\(([^)]+)\)/)?.[1]?.trim();
        const name = (nameFromTitle ?? arabicPart ?? slug).replace(/\s+كرة سلة$/, "").trim();
        const nameEn = englishPart && /[A-Za-z]/.test(englishPart) ? englishPart : title.match(/\(([^)]*[A-Za-z][^)]*)\)/)?.[1]?.trim() ?? null;
        let club = clubsBySlug.get(slug);
        if (!club) {
            club = {
                id: slug, slug, name, nameEn: null, governorateId: null, city: null,
                description: null, logoUrl: null, importBatch: 3,
            };
            clubsBySlug.set(slug, club);
            clubs.push(club);
            stats.addedClubs += 1;
        }
        club.nameEn = nameEn;
        club.sourcePath = path;
        if (normalizeName(club.name) !== normalizeName(name)) {
            club.alternateNames = [...new Set([...(club.alternateNames ?? []), name])];
        }
        // Location block between معلومات النادي and فرق النادي.
        const infoStart = html.indexOf("معلومات النادي");
        const infoEnd = html.indexOf("فرق النادي", infoStart);
        const infoText = infoStart >= 0
            ? stripTags(html.slice(infoStart, infoEnd > infoStart ? infoEnd : infoStart + 3000)
                .replace(/<style[\s\S]*?<\/style>/g, " "))
            : "";
        const locationMatch = infoText.match(/(?:المنطقة|العنوان|الموقع)\s*[:：]?\s*([^📍]{2,60})/);
        const locationText = locationMatch && !locationMatch[1].includes("لم تضف")
            ? locationMatch[1].replace(/الموقع على الخريطة/g, "").trim()
            : null;
        if (locationText) {
            club.city = locationText;
            const region = REGIONS.find((r) => locationText.includes(r));
            if (region) club.governorateId = governorateFor(`منطقة ${region}`);
        }
        // Team sections: <details class="tm"><summary>NAME | CATEGORY</summary>
        // ... <a href="t-...">← صفحة الفريق الكاملة</a>
        const clubTeams = [];
        for (const section of html.matchAll(/<details class="tm"[^>]*>([\s\S]*?)<\/details>/g)) {
            const summary = stripTags(section[1].match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1] ?? "");
            const fullLink = linksIn(section[1]).find((l) => l.text.includes("صفحة الفريق الكاملة"));
            if (!summary) continue;
            const [teamName, category] = summary.split("|").map((part) => part?.trim());
            const teamSlug = slugFromHref(fullLink?.href);
            const candidates = teamSlug ? teamsBySlugOrAlias.get(teamSlug) ?? [] : [];
            let linked = 0;
            for (const team of candidates) {
                if (team.clubId && team.clubId !== club.id) {
                    addConflict({
                        key: `club-link|${team.id}`, sourcePath: path,
                        existing: { home: team.name, away: team.clubId, homeScore: null, awayScore: null, sourceUrl: null },
                        stageCard: { home: teamName, away: club.id, homeScore: null, awayScore: null, date: null },
                    });
                } else if (linkTeamToClub(team, club)) linked += 1;
            }
            if (candidates.length === 0) stats.unlinkedClubTeamSlugs += 1;
            clubTeams.push({ teamName, category: category ?? null, teamSlug, linkedTeamRecords: linked, candidateRecords: candidates.length });
        }
        clubExtracts.push({
            slug, path, name: club.name, pageName: name, nameEn,
            city: club.city, governorateId: club.governorateId,
            teams: clubTeams,
        });
        if ((index + 1) % 50 === 0) console.log(`  clubs ${index + 1}/${paths.length}`);
    }
    console.log(`Club pages: ${stats.clubPages}, clubs total ${clubs.length}, linked teams +${stats.linkedTeamsToClubs}`);
}

// Candidate duplicate clubs: same normalized name, different slugs.
// Recorded only — merging needs a human decision.
const clubsByNormalizedName = new Map();
for (const club of clubs) {
    const key = normalizeName(club.name.replace(/^نادي\s+/, ""));
    if (!clubsByNormalizedName.has(key)) clubsByNormalizedName.set(key, []);
    clubsByNormalizedName.get(key).push(club.slug);
}
const candidateClubMerges = [...clubsByNormalizedName.entries()]
    .filter(([, slugs]) => slugs.length > 1)
    .map(([name, slugs]) => ({ name, slugs, evidence: "same normalized club name" }));
// Stronger evidence: a team page links the named club page while the team
// record points at a club-cNN record of the same name.
{
    const seen = new Set(candidateClubMerges.map((c) => [...c.slugs].sort().join("|")));
    for (const conflict of conflicts.filter((c) => c.key.startsWith("club-link|"))) {
        const slugs = [conflict.existing.away, conflict.stageCard.away].sort();
        if (seen.has(slugs.join("|"))) continue;
        seen.add(slugs.join("|"));
        candidateClubMerges.push({
            name: conflict.existing.home, slugs,
            evidence: `team page ${conflict.sourcePath} links ${conflict.stageCard.away} as the club page`,
        });
    }
}

const meta = read("meta.json");
meta.batch = 3;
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
meta.batch3 = { ...stats, unparsedPages: unparsed.length, candidateClubMerges: candidateClubMerges.length, requests: { ...fetchStats } };
meta.assumptions = [
    ...meta.assumptions.filter((a) => !a.startsWith("Batch 3")),
    "Batch 3: senior detailed results exist on the client site only for recent rounds (team pages say so explicitly); published senior tables therefore remain partly unverifiable from detailed matches — documented in DISCREPANCIES.md, never back-filled by invention.",
    "Batch 3: a result found only on a senior team page is stored with that team as home (له-عليه orientation); standings are unaffected.",
    "Batch 3: club identity is the club-page slug; same-name clubs under different slugs are recorded as merge candidates in club-extracts.json and NOT merged.",
    "Batch 3: club city/governorate come only from the club page info block when published; most pages say لم تضف بعد.",
];

writeJson(join(IMPORTED_DIR, "competitions.json"), competitions);
writeJson(join(IMPORTED_DIR, "seasons.json"), seasons);
writeJson(join(IMPORTED_DIR, "stages.json"), stages);
writeJson(join(IMPORTED_DIR, "groups.json"), groups);
writeJson(join(IMPORTED_DIR, "teams.json"), teams);
writeJson(join(IMPORTED_DIR, "clubs.json"), clubs);
writeJson(join(IMPORTED_DIR, "governorates.json"), governorates);
writeJson(join(IMPORTED_DIR, "participations.json"), participations);
writeJson(join(IMPORTED_DIR, "matches.json"), matches);
writeJson(join(IMPORTED_DIR, "published-standings.json"), publishedStandings);
writeJson(join(IMPORTED_DIR, "club-extracts.json"), { clubs: clubExtracts, candidateClubMerges, unparsed });
writeJson(join(IMPORTED_DIR, "source-refs.json"), sourceRefs);
writeJson(join(IMPORTED_DIR, "meta.json"), meta);

console.log(`\nBatch 3: +${stats.addedMatches} matches (${stats.duplicateMatches} duplicates, ${stats.filledMatches} filled), +${stats.addedTeams} teams, +${stats.addedClubs} clubs, ${stats.linkedTeamsToClubs} team-club links, ${stats.conflicts} conflicts, ${unparsed.length} unparsed`);
console.log(`Totals: ${competitions.length} competitions, ${stages.length} stages, ${groups.length} groups, ${teams.length} teams, ${clubs.length} clubs, ${matches.length} matches, ${publishedStandings.length} published tables`);
console.log(`Requests: ${fetchStats.network} network, ${fetchStats.cache} cache`);
