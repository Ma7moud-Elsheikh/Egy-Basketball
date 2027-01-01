// Adapters from the two on-disk datasets to the domain contract in "@/types".
//
// INTERNAL: only files inside src/lib/data may import this module.
//
// The imported JSON already follows the Phase-1 model, but it carries
// extraction bookkeeping fields (sourcePath, importBatch, ...) and a few
// presentation problems the adapter fixes WITHOUT touching the source files
// or resolving any of the client's data conflicts:
//   - team slugs repeat across competitions (the same club fields a team
//     per competition), so duplicated slugs fall back to the unique team id;
//   - competition names keep the client's SEO suffixes, trimmed for display;
//   - group notes written by the extractor are replaced with a visitor
//     facing note, and a table whose published version covers more played
//     matches than the extracted results is marked provisional;
//   - a match start at exactly midnight means "date only" on the source
//     cards, flagged so the UI never shows a fake 12:00 AM kick-off;
//   - the published venue name is kept as display text (venueName); no
//     venue records are invented for it;
//   - polluted display names are cleaned (a match date glued to a team
//     name, a club card's "name + region + N فريق" flattened into the name)
//     without changing ids, slugs or identity: same-named clubs/teams are
//     NEVER merged here, they are only told apart in the UI;
//   - competition gender/scope/governorate are re-derived from the name
//     when the name states them plainly (شابات is female, a منطقة/محافظة
//     competition is regional, كأس إفريقيا is international);
//   - batch 5 (docs/DATA_CLEANUP_REPORT_2026-12-26.md): OCR spelling
//     damage in team/club/venue names is normalized, venue names get one
//     suffix/abbreviation form, the 21 teams whose club is confirmed by a
//     unique exact club record are linked (the other 373 stay honestly
//     unlinked), news excerpts pasted from another article are regenerated
//     from the article's own body, and 3 plainly wrong news categories
//     are corrected. Same-named records are still never merged;
//   - a stage that merely duplicates another stage of the same competition
//     (WBLA "دور المجموعات" st-239 re-listed the group matches under variant
//     team names) is dropped from display, and matches whose teams do not
//     belong to their recorded group are shown under an explicit
//     "غير مربوطة بمجموعة" group instead of polluting a real group's table.
//     Both are documented in docs/migration/DISCREPANCIES.md.
// Players, coaches and venues do not exist in the imported data: those
// collections stay empty and the UI hides their sections (see
// getDataAvailability in store.ts). Nothing is back-filled from the mock.

import type {
    Club,
    CoachAssignment,
    Competition,
    Governorate,
    Group,
    Match,
    NewsArticle,
    NewsCategory,
    Person,
    RosterEntry,
    Season,
    Stage,
    Team,
    TeamParticipation,
    Venue,
} from "@/types";
import { clubLogoByName, competitionLogoBySlug, newsImageBySlug } from "./image-map";
import {
    generatedClubLogoBySlug,
    generatedCompetitionImageBySlug,
    generatedTeamLogoBySlug,
    generatedVenueImageBySlug,
} from "./generated-image-map";
import { normalizeSearchText } from "@/lib/text";
import { newsBannerImageBySlug } from "./news-banner-map";
import type { DataSource } from "./source";

// ---------------------------------------------------------------------------
// Dataset shape shared by both sources
// ---------------------------------------------------------------------------

/** Mock match fixture: dates are relative to "today" (see src/data/mock/README.md). */
export type MatchFixture = Omit<
    Match,
    "startsAt" | "startsAtIsDateOnly" | "venueName" | "updatedAt" | "postponedTo"
> & {
    dayOffset: number;
    time: string;
    /** Relative form of Match.postponedTo in the fixtures. */
    postponedDayOffset: number | null;
    postponedTime: string | null;
};

/** Mock news fixture: the publish date is relative to "today". */
export type NewsFixture = Omit<NewsArticle, "publishedAt"> & {
    publishedDayOffset: number;
    publishedTime: string;
};

export type Dataset = {
    source: DataSource;
    governorates: Governorate[];
    venues: Venue[];
    competitions: Competition[];
    seasons: Season[];
    stages: Stage[];
    groups: Group[];
    clubs: Club[];
    teams: Team[];
    participations: TeamParticipation[];
    people: Person[];
    roster: RosterEntry[];
    coachAssignments: CoachAssignment[];
    newsCategories: NewsCategory[];
    /** Fixed-date matches (imported). Empty for the mock, which uses fixtures. */
    matches: Match[];
    matchFixtures: MatchFixture[];
    /** Fixed-date news, newest first (imported). Empty for the mock. */
    news: NewsArticle[];
    newsFixtures: NewsFixture[];
};

// ---------------------------------------------------------------------------
// Raw imported shapes: the model plus extraction bookkeeping we drop here.
// ---------------------------------------------------------------------------

type RawClub = Club & { sourcePath?: string; alternateNames?: string[]; importBatch?: number };
type RawTeam = Team & { importBatch?: number };
type RawStage = Stage & { sourcePath?: string };
type RawGroup = Group & { sourcePath?: string; sourceGroupHref?: string };
type RawMatch = Omit<Match, "venueName" | "startsAtIsDateOnly"> & {
    venueName?: string | null;
    sourceStagePath?: string;
};

/**
 * One published standings table, kept verbatim by the migration for
 * verification ONLY (batch 6 decision, docs/STANDINGS_VERIFICATION_2026-12-26.md):
 * the single display source for every standings table is the table computed
 * from the recorded matches (computeStandings). Published tables are never
 * rendered; here they only flag a computed table as provisional/incomplete
 * when they cover more played matches than the extracted results, and
 * scripts/standings-verification.mjs compares them against the computed
 * tables offline.
 */
export type PublishedStandingsTable = {
    groupId?: string;
    /** Batch-1 tables carry no groupId; their heading is the group name. */
    heading?: string;
    rows: ReadonlyArray<{ played?: number }>;
};

export type ImportedRaw = {
    governorates: Governorate[];
    venues: Venue[];
    competitions: Competition[];
    seasons: Season[];
    stages: RawStage[];
    groups: RawGroup[];
    clubs: RawClub[];
    teams: RawTeam[];
    participations: TeamParticipation[];
    matches: RawMatch[];
    newsCategories: NewsCategory[];
    news: NewsArticle[];
    publishedStandings: PublishedStandingsTable[];
};

export type MockRaw = {
    governorates: Governorate[];
    venues: Venue[];
    competitions: Competition[];
    seasons: Season[];
    stages: Stage[];
    groups: Group[];
    clubs: Club[];
    teams: Team[];
    participations: TeamParticipation[];
    people: Person[];
    roster: RosterEntry[];
    coachAssignments: CoachAssignment[];
    newsCategories: NewsCategory[];
    matchFixtures: MatchFixture[];
    newsFixtures: NewsFixture[];
};

// ---------------------------------------------------------------------------
// Presentation fixes (display only; source files are never modified)
// ---------------------------------------------------------------------------

const SEO_SUFFIXES = [
    " — النتائج والترتيب",
    " - النتائج والترتيب",
    " والنتائج الكاملة",
    ": نتائج كل يوم والمجموعتين",
    ": المراكز 1-4 والمراكز 5-8",
] as const;
// Article/page-title wording the extractor glued onto competition and
// stage names ("نتائج وترتيب بطولة القاهرة...", "جدول ترتيب نهائيات...").
// Display only: ids, slugs and the source files never change, and the
// competition itself stays selectable in filters under its clean name.
const SEO_PREFIXES = [
    "نتائج وترتيب ",
    "جدول ترتيب ",
    "ترتيب مجموعات ",
    "ترتيب نهائيات ",
    "ترتيب نهائي ",
] as const;

/** Trims the client's page-title wording from a competition name for display. */
export function cleanCompetitionName(name: string): string {
    let cleaned = name.trim();
    for (const suffix of SEO_SUFFIXES) {
        if (cleaned.endsWith(suffix)) cleaned = cleaned.slice(0, -suffix.length).trim();
    }
    for (const prefix of SEO_PREFIXES) {
        if (cleaned.startsWith(prefix)) cleaned = cleaned.slice(prefix.length).trim();
    }
    return cleaned || name;
}

/**
 * Stage names get the same page-title trim; the import residue
 * "بعد اللقطة" (matches recorded after the source snapshot) is shown
 * with clean wording instead of extractor jargon.
 */
export function cleanStageName(name: string): string {
    if (name.trim() === "بعد اللقطة") return "مباريات لاحقة";
    return cleanCompetitionName(name);
}

const ARABIC_MONTHS =
    "يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر";
const TRAILING_DATE = new RegExp(`\\s+\\d{1,2}\\s+(?:${ARABIC_MONTHS})(?:\\s+\\d{4})?\\s*$`);

/**
 * Removes a match date glued to the end of a team name by the extractor
 * ("العبور 5 ديسمبر 2026", "بريف هارتس (Bravehearts) 13 ديسمبر" — 9 records).
 * Names that ARE a date ("6 أكتوبر", "15 مايو (ب)") are untouched: the date
 * must follow real name text. Identity, id and slug never change.
 */
/**
 * One canonical display spelling per club name (batch 6): the source writes
 * the same team with and without hamza («الاهلي» 29 records vs «الأهلي» 12,
 * «مصر للتامين» vs «مصر للتأمين» 18 each), so a standings table could show
 * two spellings of one name. Only the observed variant spellings are mapped,
 * on the base name before a squad suffix («الاهلي (ب)» -> «الأهلي (ب)»);
 * identity, id and slug never change, and (أ)/(ب) squads stay distinct.
 */
const CANONICAL_TEAM_NAMES: Readonly<Record<string, string>> = {
    الاهلي: "الأهلي",
    "مصر للتامين": "مصر للتأمين",
    "ابو كبير": "أبو كبير",
    "اسيوط الرياضي": "أسيوط الرياضي",
    "العاب دمنهور": "ألعاب دمنهور",
    "مركز شباب التجمع الاول": "مركز شباب التجمع الأول",
    الشرقيه: "الشرقية",
    الصفوه: "الصفوة",
};

/**
 * OCR/extraction spelling damage observed in team, club and venue names
 * (batch 5 census, docs/DATA_CLEANUP_REPORT_2026-12-26.md): the same word
 * is mangled the same way everywhere («طالئع» for طلائع, «االهلي» for
 * الأهلي, «مرص» for مصر, «بالتينيوم» for بلاتينيوم). Only these observed
 * tokens are rewritten, as whole words; identity, ids and slugs never
 * change, and two different names are never merged by this — a venue whose
 * name is two club names glued together stays glued (documented for the
 * client), just spelled correctly.
 */
const SPELLING_FIXES: ReadonlyArray<readonly [RegExp, string]> = [
    [/طالئع/g, "طلائع"],
    [/االهلي/g, "الأهلي"],
    [/الاهلي/g, "الأهلي"],
    [/االهل(?=\s|$)/g, "الأهلي"],
    [/المرصية/g, "المصرية"],
    [/مرص(?=\s|$)/g, "مصر"],
    [/لالتصاالت/g, "للاتصالات"],
    [/بالتينيوم/g, "بلاتينيوم"],
    [/االنتاج/g, "الإنتاج"],
    [/االول(?=\s|$|\))/g, "الأول"],
    [/نرص(?=\s|$)/g, "نصر"],
    [/للتامي(?=\s|$)/g, "للتأمين"],
    [/للتامين(?=\s|$)/g, "للتأمين"],
    [/للبت ول/g, "للبترول"],
    [/بت وجيت/g, "بتروجيت"],
    [/الأسكندرية/g, "الإسكندرية"],
    [/ايروسبورت/g, "إيروسبورت"],
];

export function fixNameSpelling(name: string): string {
    let cleaned = name;
    for (const [pattern, replacement] of SPELLING_FIXES) {
        cleaned = cleaned.replace(pattern, replacement);
    }
    return cleaned;
}

/**
 * Venue display name (batch 5): spelling fixes, the «م.ش.» abbreviation
 * expanded («م.ش.الجزيرة» -> «مركز شباب الجزيرة», the form other records
 * already use), a squad suffix written before the name moved after it
 * («(أ) المقاولون العرب» -> «المقاولون العرب (أ)», «(ب) (ب) 15 مايو» ->
 * «15 مايو (ب)»), the extractor tail «رئيس لجنة المسابقات» dropped, and a
 * consecutively repeated word collapsed («وادي دجلة المعادي المعادي» ->
 * «وادي دجلة المعادي»). Records stay separate: two venues that clean to
 * the same name keep their own ids/pages and both stay selectable.
 */
export function cleanVenueName(name: string): string {
    let cleaned = fixNameSpelling(name.trim().replace(/\s+/g, " "));
    cleaned = cleaned
        .replace(/\s*رئيس (?:جلنة|لجنة)(?:\s+(?:املسابقات|المسابقات))?\s*$/, "")
        .replace(/^م\.ش\.\s*/, "مركز شباب ")
        .replace(/^م ش\s+/, "مركز شباب ")
        .replace(/([^\s(])\(/g, "$1 (")
        .trim();
    // Leading squad suffixes move to the end, merged with any trailing
    // ones and de-duplicated («(أ) بلاتينيوم (ب)» -> «بلاتينيوم (أ) (ب)»).
    const suffixes: string[] = [];
    let rest = cleaned;
    for (;;) {
        const match = rest.match(/^\(([^()]+)\)\s+(.*)$/);
        if (!match) break;
        if (!suffixes.includes(match[1].trim())) suffixes.push(match[1].trim());
        rest = match[2].trim();
    }
    if (suffixes.length > 0 && rest) {
        const trailing: string[] = [];
        for (;;) {
            const match = rest.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
            if (!match || !match[1].trim()) break;
            trailing.unshift(match[2].trim());
            rest = match[1].trim();
        }
        for (const suffix of trailing) {
            if (!suffixes.includes(suffix)) suffixes.push(suffix);
        }
        cleaned = `${rest} ${suffixes.map((suffix) => `(${suffix})`).join(" ")}`;
    }
    // Collapse a consecutively repeated word («الزهور الزهور»).
    cleaned = cleaned.replace(/(\S+)(\s+\1)+(?=\s|$)/g, "$1");
    return cleaned || name.trim();
}

export function cleanTeamName(name: string): string {
    const withoutDate = fixNameSpelling(name.replace(TRAILING_DATE, "").trim());
    // One spacing form for the squad suffix: «الزهور ( ب )» / «السكة الحديد(أ)»
    // both become «الزهور (ب)» / «السكة الحديد (أ)».
    const spaced = withoutDate
        .replace(/\s+/g, " ")
        .replace(/\s*\(\s*([^()]+?)\s*\)\s*$/, " ($1)")
        .trim();
    const suffix = spaced.match(/^(.*?)\s*(\([^()]+\))$/);
    const base = suffix ? suffix[1].trim() : spaced;
    const canonical = CANONICAL_TEAM_NAMES[base];
    const cleaned = canonical ? (suffix ? `${canonical} ${suffix[2]}` : canonical) : spaced;
    return cleaned || name.trim();
}

/**
 * Region wordings printed on the source club cards, longest first so
 * "قنا والأقصر والبحر الأحمر" wins over any shorter tail. Every one of the
 * 243 suffixed club names in the 2026-12-18 snapshot ends with one of these.
 */
const CLUB_CARD_REGIONS = [
    "قنا والأقصر والبحر الأحمر",
    "الدقهلية ودمياط",
    "السويس والإسماعيلية",
    "أولمبياد الجامعات المصرية",
    "كفر الشيخ",
    "غير محدد",
    "الإسكندرية",
    "القاهرة",
    "الجيزة",
    "الشرقية",
    "الغربية",
    "البحيرة",
    "بورسعيد",
    "أسيوط",
    "إفريقيا",
] as const;

export type ParsedClubName = {
    name: string;
    regionLabel: string | null;
    declaredTeamCount: number | null;
};

/**
 * Splits a flattened club-card label back into its parts:
 * "الزمالك الجيزة 9 فريق" -> { name: "الزمالك", regionLabel: "الجيزة",
 * declaredTeamCount: 9 }. Names without the "N فريق" suffix, or with a tail
 * that is not a known region, are returned unchanged (never guessed).
 * "غير محدد" (unspecified) becomes a null region, not a place.
 */
export function parseClubCardName(rawName: string): ParsedClubName {
    const match = rawName.trim().match(/^(.*?)\s+(\d+)\s*فريق$/);
    if (!match) return { name: rawName.trim(), regionLabel: null, declaredTeamCount: null };

    const base = match[1].trim();
    const region = CLUB_CARD_REGIONS.find((candidate) => base.endsWith(` ${candidate}`));
    if (!region) return { name: rawName.trim(), regionLabel: null, declaredTeamCount: null };

    const name = base.slice(0, -(region.length + 1)).trim();
    if (!name) return { name: rawName.trim(), regionLabel: null, declaredTeamCount: null };

    return {
        name,
        regionLabel: region === "غير محدد" ? null : region,
        declaredTeamCount: Number(match[2]),
    };
}

/** Governorate a region label belongs to, when the dataset has that governorate. */
const REGION_GOVERNORATE_ALIASES: Record<string, string> = {
    "الدقهلية ودمياط": "الدقهلية",
    "قنا والأقصر والبحر الأحمر": "قنا",
    "السويس والإسماعيلية": "الإسماعيلية",
};

const FEMALE_WORDS = /(شابات|ناشئات|بنات|إناث|سيدات|آنسات|طالبات)/;
const MALE_WORDS = /(شباب|ناشئين|بنين|أولاد|رجال)/;
const INTERNATIONAL_WORDS = /(كأس إفريقيا|بطولة إفريقيا|البطولات الدولية|الدولية|العالمية)/;

/**
 * Re-derives gender/scope/governorate from the competition name when the
 * name states them plainly and the imported fields disagree. The 5am audit
 * found شابات competitions filed as بنين, Alexandria/Cairo zone competitions
 * filed as national, and the Africa 3x3 cups filed as national. Mixed
 * "أولاد وبنات" festivals keep their imported gender (the model has no mixed
 * value) and are documented instead of guessed.
 */
export function classifyCompetition(
    competition: Competition,
    governorates: readonly Governorate[],
): Competition {
    const name = competition.name;
    let { gender, scope, governorateId } = competition;

    const female = FEMALE_WORDS.test(name);
    const male = MALE_WORDS.test(name);
    if (female && !male) gender = "female";
    else if (male && !female) gender = "male";

    if (INTERNATIONAL_WORDS.test(name)) {
        scope = "international";
        governorateId = null;
    } else {
        // A named zone/governorate in the title means a regional competition,
        // e.g. "منطقة القاهرة الممتاز رجال", "الإسكندرية: تحت 14 سنة",
        // "بطولة الدقهلية ودمياط تحت 14 (بنين)".
        const region = CLUB_CARD_REGIONS.filter(
            (candidate) => candidate !== "غير محدد" && candidate !== "إفريقيا",
        ).find((candidate) => name.includes(candidate));
        if (region && scope === "national") {
            scope = "regional";
            const governorateName = REGION_GOVERNORATE_ALIASES[region] ?? region;
            governorateId =
                governorates.find((item) => item.name === governorateName)?.id ?? governorateId;
        }
    }

    if (
        gender === competition.gender &&
        scope === competition.scope &&
        governorateId === competition.governorateId
    ) {
        return competition;
    }
    return { ...competition, gender, scope, governorateId };
}

/**
 * Team slugs must be unique (they are URLs), but the imported data repeats
 * the source slug for every competition a club plays in. Duplicated slugs
 * fall back to the team id, which is already unique.
 */
export function withUniqueTeamSlugs(teams: readonly Team[]): Team[] {
    const counts = new Map<string, number>();
    for (const team of teams) counts.set(team.slug, (counts.get(team.slug) ?? 0) + 1);

    const used = new Set<string>();
    return teams.map((team) => {
        let slug = (counts.get(team.slug) ?? 0) > 1 ? team.id : team.slug;
        if (used.has(slug)) slug = team.id;
        used.add(slug);
        return slug === team.slug ? team : { ...team, slug };
    });
}

// The extractor's exact note texts (all three wordings in the imported
// snapshot). Phase 4: only these literal notes are replaced — an admin
// note that merely mentions «وقت الاستخراج» is the admin's own words and
// must survive.
const EXTRACTION_NOTES: ReadonlySet<string> = new Set([
    "لا يوجد جدول ترتيب منشور على الصفحة وقت الاستخراج.",
    "لا يوجد جدول ترتيب منشور على صفحة البطولة وقت الاستخراج.",
    "لا يوجد جدول ترتيب منشور على صفحة المرحلة وقت الاستخراج.",
]);

/** True only for the extractor's literal notes, never for admin wording. */
export function isExtractionNote(note: string): boolean {
    return EXTRACTION_NOTES.has(note.trim());
}
const INCOMPLETE_TABLE_NOTE =
    "جدول مؤقت: محسوب من النتائج المسجلة حتى الآن، وقد لا يشمل كل مباريات الجولات السابقة.";
const RECORDED_TABLE_NOTE = "جدول محسوب من النتائج المسجلة حتى الآن.";

const COUNTED_STATUSES: ReadonlySet<Match["status"]> = new Set(["finished", "forfeit", "awarded"]);

/**
 * Replaces extractor notes with visitor-facing ones and marks a group
 * provisional when its published table covers more played matches than the
 * extracted results (the computed table is then knowingly incomplete), or
 * when a result is under appeal.
 */
function adaptGroups(
    groups: readonly RawGroup[],
    matches: readonly RawMatch[],
    publishedStandings: readonly PublishedStandingsTable[],
): Group[] {
    const countedByGroup = new Map<string, number>();
    const appealGroups = new Set<string>();
    for (const match of matches) {
        if (COUNTED_STATUSES.has(match.status) && match.homeScore !== null) {
            countedByGroup.set(match.groupId, (countedByGroup.get(match.groupId) ?? 0) + 1);
        }
        if (match.status === "appeal_pending") appealGroups.add(match.groupId);
    }

    const publishedPlayedByGroup = new Map<string, number>();
    const groupsByUniqueName = new Map<string, string>();
    const nameCounts = new Map<string, number>();
    for (const group of groups) {
        nameCounts.set(group.name, (nameCounts.get(group.name) ?? 0) + 1);
    }
    for (const group of groups) {
        if (nameCounts.get(group.name) === 1) groupsByUniqueName.set(group.name, group.id);
    }
    for (const table of publishedStandings) {
        const groupId =
            table.groupId ?? (table.heading ? groupsByUniqueName.get(table.heading) : undefined);
        if (!groupId) continue;
        const played = table.rows.reduce((sum, row) => sum + (row.played ?? 0), 0);
        publishedPlayedByGroup.set(groupId, played);
    }

    return groups.map((group) => {
        const notes = group.notes.filter((note) => !isExtractionNote(note));
        const hadExtractionNote = notes.length !== group.notes.length;
        const publishedPlayed = publishedPlayedByGroup.get(group.id);
        const counted = countedByGroup.get(group.id) ?? 0;
        const incomplete = publishedPlayed !== undefined && publishedPlayed > counted * 2;

        if (incomplete && !notes.includes(INCOMPLETE_TABLE_NOTE)) {
            notes.push(INCOMPLETE_TABLE_NOTE);
        } else if (hadExtractionNote && counted > 0 && !notes.includes(RECORDED_TABLE_NOTE)) {
            notes.push(RECORDED_TABLE_NOTE);
        }

        return {
            id: group.id,
            stageId: group.stageId,
            name: group.name,
            order: group.order,
            zones: group.zones,
            isProvisional: group.isProvisional || incomplete || appealGroups.has(group.id),
            notes,
        };
    });
}

function adaptImportedMatch(match: RawMatch): Match {
    return {
        id: match.id,
        groupId: match.groupId,
        round: match.round,
        homeTeamId: match.homeTeamId,
        awayTeamId: match.awayTeamId,
        venueId: match.venueId,
        venueName: match.venueId ? null : match.venueName ? cleanVenueName(match.venueName) : null,
        startsAt: match.startsAt,
        // Source cards are date-only for these: midnight is a placeholder.
        startsAtIsDateOnly: match.startsAt.slice(11, 19) === "00:00:00",
        status: match.status,
        statusNote: match.statusNote,
        homeScore: match.homeScore,
        awayScore: match.awayScore,
        quarterScores: match.quarterScores,
        period: match.period,
        postponedTo: match.postponedTo,
        forfeitedByTeamId: match.forfeitedByTeamId,
        sourceName: match.sourceName,
        sourceUrl: match.sourceUrl,
        updatedAt: match.updatedAt,
    };
}

const byStartsAtThenId = (a: Match, b: Match): number =>
    Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id);

const byPublishedAtDescThenId = (a: NewsArticle, b: NewsArticle): number =>
    Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || a.id.localeCompare(b.id);

// ---------------------------------------------------------------------------
// Structural display fixes: duplicate stages, missing participations,
// matches recorded under a group neither team belongs to.
// ---------------------------------------------------------------------------

const GENERIC_TEAM_TOKENS = new Set([
    "women",
    "woman",
    "bbc",
    "club",
    "basketball",
    "team",
    "نادي",
    "فريق",
]);

function teamNameTokens(name: string): Set<string> {
    return new Set(
        cleanTeamName(name)
            .toLowerCase()
            .split(/[^\p{L}\p{N}]+/u)
            // Length 2 keeps acronym pieces ("C.N.S.S. (سي إن إس إس)") matchable;
            // a false overlap still needs the same time, score and both sides.
            .filter((token) => token.length >= 2 && !GENERIC_TEAM_TOKENS.has(token)),
    );
}

function tokensOverlap(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
    for (const token of a) if (b.has(token)) return true;
    return false;
}

type Structure = {
    stages: RawStage[];
    groups: RawGroup[];
    participations: TeamParticipation[];
    matches: RawMatch[];
};

/**
 * The same fixture extracted twice under variant team names ("الجيش الرواندي
 * (APR)" vs "APR WOMEN BBC (الجيش الرواندي)"): same competition, same real
 * start time (never a date-only midnight), same score, and a shared name
 * token on both sides. Coincidental same-time same-score youth matches
 * (20-0 forfeits) share no team tokens and are not duplicates.
 */
function isDuplicateFixture(
    a: RawMatch,
    b: RawMatch,
    tokensByTeamId: ReadonlyMap<string, ReadonlySet<string>>,
): boolean {
    if (a.startsAt !== b.startsAt || a.startsAt.slice(11, 19) === "00:00:00") return false;
    if (a.homeScore === null || a.awayScore === null) return false;
    const aHome = tokensByTeamId.get(a.homeTeamId) ?? new Set<string>();
    const aAway = tokensByTeamId.get(a.awayTeamId) ?? new Set<string>();
    const bHome = tokensByTeamId.get(b.homeTeamId) ?? new Set<string>();
    const bAway = tokensByTeamId.get(b.awayTeamId) ?? new Set<string>();
    const sameOrientation =
        a.homeScore === b.homeScore &&
        a.awayScore === b.awayScore &&
        tokensOverlap(aHome, bHome) &&
        tokensOverlap(aAway, bAway);
    const swappedOrientation =
        a.homeScore === b.awayScore &&
        a.awayScore === b.homeScore &&
        tokensOverlap(aHome, bAway) &&
        tokensOverlap(aAway, bHome);
    return sameOrientation || swappedOrientation;
}

/**
 * Drops a stage that merely re-lists another stage's fixtures. In the
 * 2026-12-18 snapshot WBLA has two group stages: the real one (groups
 * A/B/C) and st-239 "دور المجموعات" whose single group re-lists 16 of the
 * 18 group matches under variant team identities, producing a second,
 * wrong standings table. A stage qualifies when at least 80% (and at
 * least 4) of its matches duplicate matches of other stages of the same
 * competition; among qualifying stages of one competition the one with
 * the most groups (the real structure) is kept. Source files and the
 * dropped records' ids are untouched — this is display only, and the
 * conflict itself stays documented for the client to resolve.
 */
function dropDuplicateStages(raw: ImportedRaw): Structure {
    const seasonById = new Map(raw.seasons.map((season) => [season.id, season]));
    const stageById = new Map(raw.stages.map((stage) => [stage.id, stage]));
    const groupById = new Map(raw.groups.map((group) => [group.id, group]));
    const competitionOfGroup = (groupId: string): string | null => {
        const group = groupById.get(groupId);
        const stage = group ? stageById.get(group.stageId) : undefined;
        return stage ? (seasonById.get(stage.seasonId)?.competitionId ?? null) : null;
    };
    const tokensByTeamId = new Map(
        raw.teams.map((team) => [team.id, teamNameTokens(team.name)] as const),
    );

    const matchesByStageId = new Map<string, RawMatch[]>();
    for (const match of raw.matches) {
        const stageId = groupById.get(match.groupId)?.stageId;
        if (!stageId) continue;
        const list = matchesByStageId.get(stageId) ?? [];
        list.push(match);
        matchesByStageId.set(stageId, list);
    }

    // Bucket by competition + start time so duplicate checks stay cheap.
    const buckets = new Map<string, RawMatch[]>();
    for (const match of raw.matches) {
        const key = `${competitionOfGroup(match.groupId)}|${match.startsAt}`;
        const list = buckets.get(key) ?? [];
        list.push(match);
        buckets.set(key, list);
    }
    const duplicatedMatchIds = new Set<string>();
    const twinStageIdsByStageId = new Map<string, Set<string>>();
    for (const bucket of buckets.values()) {
        if (bucket.length < 2) continue;
        for (const match of bucket) {
            const stageId = groupById.get(match.groupId)?.stageId;
            if (!stageId) continue;
            for (const other of bucket) {
                const otherStageId = groupById.get(other.groupId)?.stageId;
                if (
                    other.id === match.id ||
                    !otherStageId ||
                    otherStageId === stageId ||
                    !isDuplicateFixture(match, other, tokensByTeamId)
                ) {
                    continue;
                }
                duplicatedMatchIds.add(match.id);
                const twins = twinStageIdsByStageId.get(stageId) ?? new Set<string>();
                twins.add(otherStageId);
                twinStageIdsByStageId.set(stageId, twins);
            }
        }
    }

    const groupsByStageId = new Map<string, number>();
    for (const group of raw.groups) {
        groupsByStageId.set(group.stageId, (groupsByStageId.get(group.stageId) ?? 0) + 1);
    }

    const candidatesByCompetition = new Map<string, RawStage[]>();
    for (const stage of raw.stages) {
        const stageMatches = matchesByStageId.get(stage.id) ?? [];
        if (stageMatches.length < 4) continue;
        const duplicated = stageMatches.filter((match) => duplicatedMatchIds.has(match.id)).length;
        if (duplicated < 4 || duplicated / stageMatches.length < 0.8) continue;
        const competitionId = seasonById.get(stage.seasonId)?.competitionId;
        if (!competitionId) continue;
        const list = candidatesByCompetition.get(competitionId) ?? [];
        list.push(stage);
        candidatesByCompetition.set(competitionId, list);
    }

    const droppedStageIds = new Set<string>();
    for (const candidates of candidatesByCompetition.values()) {
        for (const candidate of candidates) {
            // Drop the re-listing only when its twins live in a stage with a
            // richer group structure (WBLA: 1 group re-listing the real
            // A/B/C stage). The real stage itself need not be a candidate:
            // a few extracted duplicates filed inside it lower its ratio.
            const twinStages = twinStageIdsByStageId.get(candidate.id) ?? new Set<string>();
            const richerTwinExists = [...twinStages].some(
                (stageId) =>
                    (groupsByStageId.get(stageId) ?? 0) > (groupsByStageId.get(candidate.id) ?? 0),
            );
            if (richerTwinExists) droppedStageIds.add(candidate.id);
        }
    }

    const droppedGroupIds = new Set(
        raw.groups.filter((group) => droppedStageIds.has(group.stageId)).map((group) => group.id),
    );
    const keptMatches = raw.matches.filter((match) => !droppedGroupIds.has(match.groupId));

    // A few duplicates were filed inside the real groups themselves (three
    // WBLA group-B matches extracted twice). Drop the later copy of a
    // duplicate fixture within one competition, preferring the copy whose
    // teams both belong to its group, then the non-"st-" extraction id.
    const participantsByGroupId = new Map<string, Set<string>>();
    for (const participation of raw.participations) {
        const set = participantsByGroupId.get(participation.groupId) ?? new Set<string>();
        set.add(participation.teamId);
        participantsByGroupId.set(participation.groupId, set);
    }
    const preference = (match: RawMatch): number => {
        const participants = participantsByGroupId.get(match.groupId);
        const bothBelong =
            participants?.has(match.homeTeamId) && participants?.has(match.awayTeamId) ? 0 : 2;
        return bothBelong + (/-st-\d+-/.test(match.id) ? 1 : 0);
    };
    const keptBuckets = new Map<string, RawMatch[]>();
    for (const match of keptMatches) {
        const key = `${competitionOfGroup(match.groupId)}|${match.startsAt}`;
        const list = keptBuckets.get(key) ?? [];
        list.push(match);
        keptBuckets.set(key, list);
    }
    const droppedMatchIds = new Set<string>();
    for (const bucket of keptBuckets.values()) {
        if (bucket.length < 2) continue;
        const sorted = [...bucket].sort(
            (a, b) => preference(a) - preference(b) || a.id.localeCompare(b.id),
        );
        for (let i = 0; i < sorted.length; i += 1) {
            if (droppedMatchIds.has(sorted[i].id)) continue;
            for (let j = i + 1; j < sorted.length; j += 1) {
                if (
                    !droppedMatchIds.has(sorted[j].id) &&
                    isDuplicateFixture(sorted[i], sorted[j], tokensByTeamId)
                ) {
                    droppedMatchIds.add(sorted[j].id);
                }
            }
        }
    }

    return {
        stages: raw.stages.filter((stage) => !droppedStageIds.has(stage.id)),
        groups: raw.groups.filter((group) => !droppedGroupIds.has(group.id)),
        participations: raw.participations.filter(
            (participation) => !droppedGroupIds.has(participation.groupId),
        ),
        matches: keptMatches.filter((match) => !droppedMatchIds.has(match.id)),
    };
}

/**
 * Two display repairs on top of the de-duplicated structure:
 * 1. A group with matches but no recorded participations (دوري المرتبط
 *    رجال/سيدات, منطقة القاهرة الممتاز رجال) gets its participants derived
 *    from the teams that actually played in it, so its standings table is
 *    not empty. Nothing is invented: only teams with a recorded match.
 * 2. A match recorded under a group NEITHER team belongs to (WBLA
 *    KPA x MFM filed under group A; two الدرجة الأولى رجال matches) is moved
 *    to an explicit "مباريات غير مربوطة بمجموعة" group of the same season.
 *    Its real group is unknown, so none is guessed; it simply stops
 *    polluting another group's table and label.
 */
function repairStructure(raw: ImportedRaw, structure: Structure): Structure {
    const participations = [...structure.participations];
    const participantsByGroupId = new Map<string, Set<string>>();
    for (const participation of participations) {
        const set = participantsByGroupId.get(participation.groupId) ?? new Set<string>();
        set.add(participation.teamId);
        participantsByGroupId.set(participation.groupId, set);
    }

    const matchesByGroupId = new Map<string, RawMatch[]>();
    for (const match of structure.matches) {
        const list = matchesByGroupId.get(match.groupId) ?? [];
        list.push(match);
        matchesByGroupId.set(match.groupId, list);
    }

    for (const [groupId, groupMatches] of matchesByGroupId) {
        if ((participantsByGroupId.get(groupId)?.size ?? 0) > 0) continue;
        const teamIds = new Set<string>();
        for (const match of groupMatches) {
            teamIds.add(match.homeTeamId);
            teamIds.add(match.awayTeamId);
        }
        for (const teamId of teamIds) {
            participations.push({
                id: `part-derived-${groupId}-${teamId}`,
                groupId,
                teamId,
            });
        }
        participantsByGroupId.set(groupId, teamIds);
    }

    const stageById = new Map(structure.stages.map((stage) => [stage.id, stage]));
    const groupById = new Map(structure.groups.map((group) => [group.id, group]));

    const unlinkedBySeasonId = new Map<string, RawMatch[]>();
    const matches = structure.matches.filter((match) => {
        const participants = participantsByGroupId.get(match.groupId);
        if (!participants || participants.size === 0) return true;
        if (participants.has(match.homeTeamId) || participants.has(match.awayTeamId)) return true;
        const group = groupById.get(match.groupId);
        const stage = group ? stageById.get(group.stageId) : undefined;
        if (!stage) return true;
        const list = unlinkedBySeasonId.get(stage.seasonId) ?? [];
        list.push(match);
        unlinkedBySeasonId.set(stage.seasonId, list);
        return false;
    });

    if (unlinkedBySeasonId.size === 0) return { ...structure, participations, matches };

    const stages = [...structure.stages];
    const groups = [...structure.groups];
    for (const [seasonId, unlinked] of unlinkedBySeasonId) {
        const stageId = `stage-unlinked-${seasonId}`;
        const groupId = `group-unlinked-${seasonId}`;
        stages.push({
            id: stageId,
            seasonId,
            name: "مباريات أخرى",
            type: "placement",
            order: 999,
            scoringRules: {
                winPoints: 2,
                lossPoints: 1,
                forfeitPoints: 0,
                awardedWinPoints: 2,
                awardedLossPoints: 1,
            },
            tieBreakers: ["league_points", "name"],
            linkedStageId: null,
        });
        groups.push({
            id: groupId,
            stageId,
            name: "مباريات غير مربوطة بمجموعة",
            order: 1,
            zones: [],
            isProvisional: true,
            notes: [
                "هذه المباريات مسجلة في المصدر دون مجموعة تنتمي إليها فرقها، فتُعرض هنا كما هي دون تخمين مجموعتها.",
            ],
        });
        for (const match of unlinked) matches.push({ ...match, groupId });
    }

    return { stages, groups, participations, matches };
}

/**
 * Confirmed team -> club linking (batch 5): of the 394 teams with no
 * clubId, exactly 21 are «<club name> (<kit colour or region>)» where ONE
 * club record carries that exact name («الزمالك (أبيض)» -> the only
 * الزمالك record, which already holds 22 same-named teams; «الصفوه أ
 * (الشرقية)» -> the only «الصفوه أ» record). Those link. Everything else
 * stays unlinked and shown honestly as such: 163 match several same-named
 * club records (identity is a client decision), 210 match none (82 are
 * bracket placeholders «فائز (1)»/«يُعلن لاحقاً», the rest foreign or
 * otherwise club-less squads). No identity is guessed.
 */
export function linkConfirmedTeams(teams: readonly Team[], clubs: readonly Club[]): Team[] {
    const keyOf = (name: string): string => {
        const normalized = normalizeSearchText(fixNameSpelling(name))
            .replace(/[^\p{L}\p{N}\s]/gu, " ")
            .replace(/\s+/g, " ")
            .trim();
        return normalized.replace(/^(النادي|نادي)\s+/, "") || normalized;
    };
    const clubsByKey = new Map<string, Club[]>();
    for (const club of clubs) {
        if (!club.nameIsRecorded) continue;
        const key = keyOf(club.name);
        clubsByKey.set(key, [...(clubsByKey.get(key) ?? []), club]);
    }
    return teams.map((team) => {
        if (team.clubId) return team;
        const match = team.name.match(/^(.*?)\s*\([^()]+\)\s*$/);
        if (!match) return team;
        const candidates = clubsByKey.get(keyOf(match[1].trim())) ?? [];
        return candidates.length === 1 ? { ...team, clubId: candidates[0].id } : team;
    });
}

/** First sentences of the article body, capped — an honest excerpt. */
export function excerptFromBody(body: string | null): string | null {
    if (!body) return null;
    const firstParagraph = body
        .split(/\n\s*\n/)[0]
        .replace(/\s+/g, " ")
        .trim();
    if (!firstParagraph) return null;
    if (firstParagraph.length <= 220) return firstParagraph;
    const cut = firstParagraph.slice(0, 220);
    const lastSpace = cut.lastIndexOf(" ");
    return `${cut.slice(0, lastSpace > 120 ? lastSpace : 220).trim()}…`;
}

/**
 * News excerpt/category repairs (batch 5 census): 8 articles carry the
 * excerpt of a DIFFERENT article (the WBLA draw excerpt pasted onto 4
 * match reports, the WBLA semi-final excerpt onto a Dakahlia U18 table
 * and the EBF players-committee article, ...). Detection is mechanical:
 * an excerpt shared verbatim by articles with different titles cannot be
 * right for all of them, so every article in such a group gets an excerpt
 * generated from its own body. Same-title duplicates keep theirs.
 * Three categories are plainly wrong against their own titles and are
 * corrected by slug (documented in the batch-5 report); nothing else is
 * reclassified by guessing.
 */
const NEWS_CATEGORY_FIXES: Readonly<Record<string, string>> = {
    // Dakahlia U18 girls table — a youth competition, not international.
    "news-dk-u18-girls-leaders-2026-12-23": "news-cat-youth",
    // EBF players committee — domestic federation news, not international.
    "news-ebf-players-committee-2026-12-23": "news-cat-general",
    // Lebanon qualifying for the World Cup — international, not general.
    "news-lebanon-world-cup-2027-qualification": "news-cat-international",
};

export function fixNewsArticles(news: readonly NewsArticle[]): NewsArticle[] {
    const titlesByExcerpt = new Map<string, Set<string>>();
    for (const article of news) {
        const key = normalizeSearchText(article.excerpt);
        const titles = titlesByExcerpt.get(key) ?? new Set<string>();
        titles.add(normalizeSearchText(article.title));
        titlesByExcerpt.set(key, titles);
    }
    return news.map((article) => {
        const sharedAcrossTitles =
            (titlesByExcerpt.get(normalizeSearchText(article.excerpt))?.size ?? 0) > 1;
        const excerpt = sharedAcrossTitles
            ? (excerptFromBody(article.body) ?? article.excerpt)
            : article.excerpt;
        const categoryId = NEWS_CATEGORY_FIXES[article.slug] ?? article.categoryId;
        return excerpt === article.excerpt && categoryId === article.categoryId
            ? article
            : { ...article, excerpt, categoryId };
    });
}

export function adaptImportedData(raw: ImportedRaw): Dataset {
    const structure = repairStructure(raw, dropDuplicateStages(raw));
    // Delivered image package (public/images/): a club's logo is looked up
    // by its exact display name; a team first by its own name, then through
    // its club record, so matches/standings show the club crest. Anything
    // the delivery table does not cover keeps a null logo (initials badge).
    const clubLogoById = new Map(
        raw.clubs.map((club) => [
            club.id,
            club.logoUrl ??
                clubLogoByName[fixNameSpelling(parseClubCardName(club.name).name)] ??
                generatedClubLogoBySlug[club.slug] ??
                null,
        ]),
    );
    const clubs: Club[] = raw.clubs.map((club) => {
        const parsed = parseClubCardName(club.name);
        const governorateName = parsed.regionLabel
            ? (REGION_GOVERNORATE_ALIASES[parsed.regionLabel] ?? parsed.regionLabel)
            : null;
        return {
            id: club.id,
            slug: club.slug,
            // 12 source club pages carry no name: keep a clear fallback
            // label for the page itself, flagged so lists can hide it.
            name: fixNameSpelling(parsed.name) || "نادي بدون اسم مسجل",
            nameIsRecorded: parsed.name !== "",
            regionLabel: parsed.regionLabel,
            declaredTeamCount: parsed.declaredTeamCount,
            nameEn: club.nameEn,
            governorateId:
                club.governorateId ??
                raw.governorates.find((item) => item.name === governorateName)?.id ??
                null,
            city: club.city,
            description: club.description,
            logoUrl: clubLogoById.get(club.id) ?? null,
        };
    });
    const teams = linkConfirmedTeams(
        raw.teams.map((team) => {
            const name = cleanTeamName(team.name);
            return {
                id: team.id,
                slug: team.slug,
                name,
                nameEn: team.nameEn,
                shortName: team.shortName,
                clubId: team.clubId,
                country: team.country,
                squadLabel: team.squadLabel,
                logoUrl:
                    team.logoUrl ??
                    clubLogoByName[name] ??
                    generatedTeamLogoBySlug[team.slug] ??
                    null,
            };
        }),
        clubs,
    ).map((team) => ({
        ...team,
        logoUrl: team.logoUrl ?? (team.clubId ? (clubLogoById.get(team.clubId) ?? null) : null),
    }));
    return {
        source: "imported",
        governorates: raw.governorates,
        // Venues come from the client's files (merged 2026-12-22); players
        // and coaches still have no records and stay empty.
        venues: (raw.venues ?? []).map((venue) => ({
            ...venue,
            name: cleanVenueName(venue.name),
            imageUrl: venue.imageUrl ?? generatedVenueImageBySlug[venue.slug] ?? null,
        })),
        competitions: raw.competitions.map((competition) =>
            classifyCompetition(
                {
                    ...competition,
                    name: cleanCompetitionName(competition.name),
                    logoUrl:
                        competition.logoUrl ??
                        competitionLogoBySlug[competition.slug] ??
                        generatedCompetitionImageBySlug[competition.slug] ??
                        null,
                },
                raw.governorates,
            ),
        ),
        seasons: raw.seasons,
        stages: structure.stages.map((stage) => ({
            id: stage.id,
            seasonId: stage.seasonId,
            name: cleanStageName(stage.name),
            type: stage.type,
            order: stage.order,
            scoringRules: stage.scoringRules,
            tieBreakers: stage.tieBreakers,
            linkedStageId: stage.linkedStageId,
        })),
        groups: adaptGroups(structure.groups, structure.matches, raw.publishedStandings),
        clubs,
        teams: withUniqueTeamSlugs(teams),
        participations: structure.participations,
        people: [],
        roster: [],
        coachAssignments: [],
        newsCategories: raw.newsCategories,
        matches: structure.matches.map(adaptImportedMatch).sort(byStartsAtThenId),
        matchFixtures: [],
        // The imported imageUrl points at the client's site and is never
        // hot-linked. Articles covered by the delivered image package keep
        // their real image; every other article gets its own realistic
        // press-style banner (scripts/news-banners/). The old pale
        // generated artwork and the site section banners are never used
        // for news, and no banner shows people.
        news: fixNewsArticles(raw.news)
            .map((article) => ({
                ...article,
                imageUrl:
                    newsImageBySlug[article.slug] ?? newsBannerImageBySlug[article.slug] ?? null,
            }))
            .sort(byPublishedAtDescThenId),
        newsFixtures: [],
    };
}

export function adaptMockData(raw: MockRaw): Dataset {
    return {
        source: "mock",
        governorates: raw.governorates,
        venues: raw.venues ?? [],
        competitions: raw.competitions,
        seasons: raw.seasons,
        stages: raw.stages,
        groups: raw.groups,
        clubs: raw.clubs.map((club) => ({
            ...club,
            nameIsRecorded: club.name.trim() !== "",
            regionLabel: club.regionLabel ?? null,
            declaredTeamCount: club.declaredTeamCount ?? null,
        })),
        teams: withUniqueTeamSlugs(raw.teams),
        participations: raw.participations,
        people: raw.people,
        roster: raw.roster,
        coachAssignments: raw.coachAssignments,
        newsCategories: raw.newsCategories,
        matches: [],
        matchFixtures: raw.matchFixtures,
        news: [],
        newsFixtures: raw.newsFixtures,
    };
}
