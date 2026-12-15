// Shared helpers for the Egy Basketball data-migration scripts.
//
// Politeness rules (hard-coded on purpose):
// - Only public pages of egybasketball.com are requested. The paths blocked
//   in robots.txt (/_gen/, /scripts/, /docs/) are refused before any request.
// - Requests are sequential with a delay between them and a clear User-Agent.
// - Every response is cached under .migration-cache/ (gitignored), so re-runs
//   do not hit the site again. Pass --refresh to bypass the cache.
// - Any 429 / 403 response stops the run immediately.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const BASE = "https://egybasketball.com";
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const CACHE_DIR = join(ROOT, ".migration-cache");
export const IMPORTED_DIR = join(ROOT, "src", "data", "imported");
export const REPORTS_DIR = join(ROOT, "docs", "migration");

const BLOCKED_PREFIXES = ["/_gen/", "/scripts/", "/docs/"];
const DELAY_MS = Number(process.env.MIGRATION_DELAY_MS ?? 1100);
const USER_AGENT =
    "EgyBasketballMigration/0.1 (offline demo data audit by the site owner's developer project)";

const refresh = process.argv.includes("--refresh");
let lastRequestAt = 0;
export const fetchStats = { network: 0, cache: 0 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cachePath(url) {
    const hash = createHash("sha256").update(url).digest("hex").slice(0, 16);
    const name = new URL(url).pathname.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80);
    return join(CACHE_DIR, `${name}-${hash}.html`);
}

/** Fetch one public page (cached). Throws on blocked paths and on 429/403. */
export async function fetchPage(pathOrUrl) {
    const url = pathOrUrl.startsWith("http") ? pathOrUrl : `${BASE}${pathOrUrl}`;
    const { pathname } = new URL(url);
    if (BLOCKED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
        throw new Error(`Refusing robots-blocked path: ${pathname}`);
    }

    const file = cachePath(url);
    if (!refresh && existsSync(file)) {
        fetchStats.cache += 1;
        return readFileSync(file, "utf8");
    }

    const wait = lastRequestAt + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();

    const response = await fetch(url, { headers: { "user-agent": USER_AGENT } });
    fetchStats.network += 1;
    if (response.status === 429 || response.status === 403) {
        throw new Error(`STOP: HTTP ${response.status} for ${url} — backing off, not retrying.`);
    }
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);

    const text = await response.text();
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(file, text);
    return text;
}

// ---------------------------------------------------------------------------
// Small HTML helpers (the source pages are generated, regular markup).
// ---------------------------------------------------------------------------

export function decodeEntities(text) {
    return text
        .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
        .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
        .replace(/&nbsp;/g, " ")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&");
}

export function stripTags(html) {
    return decodeEntities(html.replace(/<[^>]+>/g, " "))
        .replace(/[‎‏‪-‮⁦-⁩]/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

export function pageTitle(html) {
    const match = html.match(/<title>(.*?)<\/title>/s);
    return match ? stripTags(match[1]) : "";
}

export function metaDescription(html) {
    const match =
        html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/) ??
        html.match(/<meta[^>]+content="([^"]*)"[^>]+name="description"/);
    return match ? decodeEntities(match[1]).trim() : "";
}

export function firstHeading(html) {
    const match = html.match(/<h1[^>]*>(.*?)<\/h1>/s);
    return match ? stripTags(match[1]) : "";
}

/** All links in a fragment: [{ href, text }]. */
export function linksIn(html) {
    return [...html.matchAll(/<a([^>]+)>(.*?)<\/a>/gs)]
        .map((match) => ({
            href: decodeEntities(match[1].match(/href="([^"]+)"/)?.[1] ?? ""),
            className: match[1].match(/class="([^"]*)"/)?.[1] ?? "",
            text: stripTags(match[2]),
        }))
        .filter((link) => link.href);
}

function parseTable(tableHtml) {
    const rows = [...tableHtml.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((rowMatch) => {
        const cells = [...rowMatch[1].matchAll(/<t([dh])[^>]*>(.*?)<\/t\1>/gs)].map((cell) => ({
            text: stripTags(cell[2]),
            links: linksIn(cell[2]),
            isHeader: cell[1] === "h",
        }));
        return cells;
    });
    return rows.filter((row) => row.length > 0);
}

/**
 * Standings-like tables in document order, each with the nearest preceding
 * h2/h3 heading. A table qualifies when its header mentions الفريق/النقاط.
 */
export function standingsTables(html) {
    const tokenPattern = /<h([23])[^>]*>(.*?)<\/h\1>|<table[^>]*>.*?<\/table>/gs;
    const tables = [];
    let heading = "";
    let headingHref = null;
    for (const token of html.matchAll(tokenPattern)) {
        if (token[2] !== undefined) {
            heading = stripTags(token[2]);
            headingHref = linksIn(token[2])[0]?.href ?? null;
            continue;
        }
        const rows = parseTable(token[0]);
        if (rows.length < 2) continue;
        const header = rows[0].map((cell) => cell.text).join(" ");
        // Stage pages use نقاط and no له/عليه columns; competition pages النقاط.
        if (!header.includes("الفريق") || !(header.includes("النقاط") || /(^| )نقاط( |$)/.test(header))) continue;
        tables.push({
            index: token.index,
            heading,
            headingHref,
            header: rows[0].map((cell) => cell.text),
            rows: rows.slice(1).map((row) => {
                const links = row.flatMap((cell) => cell.links);
                return {
                    cells: row.map((cell) => cell.text.replace(/\s*النادي\s*$/, "").trim()),
                    // The extra <a class="clb">النادي</a> is the club page, not the team.
                    teamLink: links.find((link) => !link.className.split(" ").includes("clb")) ?? null,
                    clubLink: links.find((link) => link.className.split(" ").includes("clb")) ?? null,
                };
            }),
        });
    }
    return tables;
}

const ARABIC_MONTHS = {
    يناير: 1, فبراير: 2, مارس: 3, أبريل: 4, ابريل: 4, مايو: 5, يونيو: 6,
    يوليو: 7, أغسطس: 8, اغسطس: 8, سبتمبر: 9, أكتوبر: 10, اكتوبر: 10,
    نوفمبر: 11, ديسمبر: 12,
};

/** "الجمعة 11 ديسمبر 2026" or "5/12/2026" -> "2026-12-11" (or null). */
export function parseArabicDate(text) {
    const named = text.match(/(\d{1,2})\s+([^\s\d]+)\s+(20\d{2})/);
    if (named && ARABIC_MONTHS[named[2]]) {
        const month = String(ARABIC_MONTHS[named[2]]).padStart(2, "0");
        return `${named[3]}-${month}-${named[1].padStart(2, "0")}`;
    }
    const numeric = text.match(/(\d{1,2})\/(\d{1,2})\/(20\d{2})/);
    if (numeric) {
        return `${numeric[3]}-${numeric[2].padStart(2, "0")}-${numeric[1].padStart(2, "0")}`;
    }
    return null;
}

/**
 * Match cards (<div class="mc ...">) in document order.
 * Two score layouts exist on the source site; both are handled.
 */
export function matchCards(html) {
    const cards = [];
    const starts = [...html.matchAll(/<div class="mc(?: ([^"]*))?"(?:\s+data-mu="([^"]+)")?>/g)];
    for (let index = 0; index < starts.length; index += 1) {
        const start = starts[index].index;
        const end = index + 1 < starts.length ? starts[index + 1].index : start + 4000;
        const fragment = html.slice(start, Math.min(end, start + 4000));
        const smalls = [...fragment.matchAll(/<small>(.*?)<\/small>/gs)].map((m) => m[1]);
        const label = stripTags(smalls[0] ?? "");
        const statusText = stripTags(fragment.match(/<span class="fin">(.*?)<\/span>/s)?.[1] ?? "");
        const noteText = stripTags(smalls[1] ?? "");
        const timeText = noteText.match(/(\d{1,2}:\d{2}\s*[صم])/)?.[1] ?? null;
        const venueText = noteText.match(/📍\s*([^|]+)/)?.[1]?.replace(/الموقع على الخريطة/g, "").trim() || null;

        let home = null;
        let away = null;
        let homeScore = null;
        let awayScore = null;

        const inline = fragment.match(
            /<a class="tl" href="([^"]+)">(.+?)<\/a>\s*<span class="sc">\s*(\d+)\s*[-–]\s*(\d+)\s*<\/span>\s*<a class="tl" href="([^"]+)">(.+?)<\/a>/s,
        );
        if (inline) {
            home = { href: inline[1], name: stripTags(inline[2]) };
            homeScore = Number(inline[3]);
            awayScore = Number(inline[4]);
            away = { href: inline[5], name: stripTags(inline[6]) };
        } else {
            const sides = [
                ...fragment.matchAll(
                    /<span class="tb[^"]*">(.*?)<b class="sv">(\d+)<\/b>(?:<i class="wchk">[^<]*<\/i>)?<\/span>/gs,
                ),
            ];
            if (sides.length >= 2) {
                const side = (match) => {
                    const links = linksIn(match[1]);
                    const link = links.find((l) => !l.className.split(" ").includes("clb"));
                    const club = links.find((l) => l.className.split(" ").includes("clb"));
                    return {
                        team: link
                            ? { href: link.href, name: link.text, clubHref: club?.href ?? null }
                            : { href: null, name: stripTags(match[1]).replace(/\s*النادي\s*$/, ""), clubHref: club?.href ?? null },
                        score: Number(match[2]),
                    };
                };
                const first = side(sides[0]);
                const second = side(sides[1]);
                home = first.team;
                homeScore = first.score;
                away = second.team;
                awayScore = second.score;
            } else {
                // Scheduled card without scores: two team links in the .vs block.
                const vs = fragment.match(/<div class="vs">(.*?)<\/div>/s)?.[1] ?? "";
                // Each side is a span.tl, with a link or (rarely) plain text.
                const sideSpans = [...vs.matchAll(/<span class="tl">(.*?)<\/span>/gs)].map((m) => m[1]);
                const sides2 = sideSpans
                    .map((span) => {
                        const link = linksIn(span).find((l) => !l.className.split(" ").includes("clb"));
                        return link
                            ? { href: link.href, name: link.text, clubHref: null }
                            : { href: null, name: stripTags(span), clubHref: null };
                    })
                    .filter((side) => side.name);
                if (sides2.length >= 2) {
                    home = sides2[0];
                    away = sides2[1];
                } else {
                    const teamLinks = linksIn(vs).filter(
                        (link) => /(^|\/)(t-|club-)/.test(link.href) && !link.className.split(" ").includes("clb"),
                    );
                    if (teamLinks.length >= 2) {
                        home = { href: teamLinks[0].href, name: teamLinks[0].text, clubHref: null };
                        away = { href: teamLinks[1].href, name: teamLinks[1].text, clubHref: null };
                    }
                }
            }
        }

        if (!home?.name || !away?.name) continue;
        cards.push({
            index: start,
            label,
            date: parseArabicDate(label),
            statusText,
            cardClass: starts[index][1] ?? "",
            noteText,
            timeText,
            venueText,
            matchHref: starts[index][2] ?? null,
            home,
            away,
            homeScore,
            awayScore,
        });
    }
    return cards;
}

/** Normalise an Arabic team name for identity matching across pages. */
export function normalizeName(name) {
    return name
        .replace(/[ً-ٰٟ]/g, "")
        .replace(/[إأآ]/g, "ا")
        .replace(/ى/g, "ي")
        .replace(/ة/g, "ه")
        .replace(/\s+/g, " ")
        .trim();
}

export function writeJson(path, value) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export function writeText(path, value) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, value.endsWith("\n") ? value : `${value}\n`);
}

/**
 * Result tables (الفريق الأول | النتيجة | الفريق الثاني) with the nearest
 * preceding heading, which carries the date / round / group on the source.
 */
export function resultTables(html) {
    const tokenPattern = /<h([23])[^>]*>(.*?)<\/h\1>|<table[^>]*>.*?<\/table>/gs;
    const tables = [];
    let heading = "";
    for (const token of html.matchAll(tokenPattern)) {
        if (token[2] !== undefined) {
            heading = stripTags(token[2]);
            continue;
        }
        const rows = parseTable(token[0]);
        if (rows.length < 2) continue;
        const header = rows[0].map((cell) => cell.text).join(" ");
        if (!header.includes("الفريق الأول") || !header.includes("النتيجة")) continue;
        const parsed = [];
        for (const row of rows.slice(1)) {
            if (row.length < 3) continue;
            const score = row[1].text.match(/(\d+)\s*[-–]\s*(\d+)/);
            parsed.push({
                home: { href: row[0].links[0]?.href ?? null, name: row[0].text },
                away: { href: row[2].links[0]?.href ?? null, name: row[2].text },
                homeScore: score ? Number(score[1]) : null,
                awayScore: score ? Number(score[2]) : null,
                note: row[1].text.replace(/[\d\s\-–]/g, "").trim() || null,
            });
        }
        tables.push({ heading, date: parseArabicDate(heading), rows: parsed });
    }
    return tables;
}

/** SportsEvent JSON-LD blocks (used by the WBLA pages with exact times). */
export function jsonLdEvents(html) {
    const events = [];
    for (const match of html.matchAll(/application\/ld\+json[^>]*>(.*?)<\/script>/gs)) {
        let data;
        try {
            data = JSON.parse(match[1]);
        } catch {
            continue;
        }
        const items = Array.isArray(data) ? data : [data];
        for (const item of items) {
            if (item?.["@type"] === "SportsEvent" && item.name) events.push(item);
        }
    }
    return events;
}
