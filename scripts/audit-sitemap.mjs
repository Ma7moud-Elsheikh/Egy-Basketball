// Local sitemap link audit — no dependence on the published site.
//
// The sitemap is split (Stage 4): /sitemap.xml is an index of sections
// at /sitemaps/sitemap/<id>.xml, generated on demand, so there is no
// single built sitemap body to read. Run a local production server and
// pass --http; the audit fetches the index and every section from it,
// then checks that every advertised
// path maps to a page that can actually open:
//   - static paths must be real built routes (.next/routes-manifest.json);
//   - dynamic paths must match a built dynamic route AND their slug/id
//     must resolve in the imported dataset, applying the same rules the
//     pages use (club slugs with a recorded name, team slugs made unique
//     exactly like withUniqueTeamSlugs in src/lib/data/adapter.ts).
// It also checks: no duplicate URLs, no form pages in the sitemap (policy
// in src/lib/sitemap-paths.ts), no legacy redirect sources advertised,
// every legacy redirect present in the build manifest as permanent (308)
// with a destination that opens, and club/team/venue/news sitemap sets
// exactly matching the dataset sets they are built from.
// Assumes the default imported dataset; build and start first, then run:
//   npm run build && npm run start -- -p 3000
//   npm run audit-sitemap -- --http http://localhost:3000 --sample 300
//
// The HTTP pass also fetches sampled paths from the local server and
// expects 200s, plus 308s with the right Location for legacy URLs.
// A legacy single-file sitemap can still be audited with --sitemap <path>
// (build manifest checks still apply).
// --sample N checks a deterministic stride sample of N sitemap paths
// (all static paths and legacy redirects are always checked); omit it to
// fetch every path, which renders thousands of pages on demand.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const argValue = (name) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : undefined;
};

if (args.includes("--help")) {
    console.log(
        "Usage: node scripts/audit-sitemap.mjs [--sitemap <path>] [--http <baseUrl>] [--sample <n>]",
    );
    process.exit(0);
}

const sitemapPath = argValue("--sitemap");
const httpBase = argValue("--http")?.replace(/\/$/, "");
const manifestPath = join(root, ".next/routes-manifest.json");

if (!existsSync(manifestPath)) {
    console.error(`audit-sitemap: routes manifest not found: ${manifestPath}\nRun \`npm run build\` first.`);
    process.exit(2);
}
if (sitemapPath && !existsSync(sitemapPath)) {
    console.error(`audit-sitemap: sitemap file not found: ${sitemapPath}`);
    process.exit(2);
}
if (!sitemapPath && !httpBase) {
    console.error(
        "audit-sitemap: the split sitemap is generated on demand; start the local " +
            "production server and pass --http http://localhost:3000 (or --sitemap <file>).",
    );
    process.exit(2);
}

// ---------------------------------------------------------------------------
// Expected identifier sets, rebuilt independently from the imported data.
// ---------------------------------------------------------------------------

const readJson = (relative) => JSON.parse(readFileSync(join(root, relative), "utf8"));
const imported = (name) => readJson(`src/data/imported/${name}.json`);

const recordedClubSlugs = new Set(
    imported("clubs")
        .filter((club) => String(club.name ?? "").trim() !== "")
        .map((club) => club.slug),
);
const competitionSlugs = new Set(imported("competitions").map((item) => item.slug));
const venueSlugs = new Set(imported("venues").map((item) => item.slug));
const newsSlugs = new Set(imported("news").map((item) => item.slug));
const matchIds = new Set(imported("matches").map((item) => item.id));

// Mirror of withUniqueTeamSlugs (src/lib/data/adapter.ts): a slug repeated
// across competitions falls back to the unique team id.
const teamSlugs = (() => {
    const teams = imported("teams");
    const counts = new Map();
    for (const team of teams) counts.set(team.slug, (counts.get(team.slug) ?? 0) + 1);
    const used = new Set();
    const slugs = new Set();
    for (const team of teams) {
        let slug = counts.get(team.slug) > 1 ? team.id : team.slug;
        if (used.has(slug)) slug = team.id;
        used.add(slug);
        slugs.add(slug);
    }
    return slugs;
})();

// The imported dataset has no people: coach/player pages cannot open, so
// any such sitemap URL is dead by construction.
const dynamicResolvers = new Map([
    ["/clubs/[slug]", recordedClubSlugs],
    ["/competitions/[slug]", competitionSlugs],
    ["/teams/[slug]", teamSlugs],
    ["/venues/[slug]", venueSlugs],
    ["/news/[slug]", newsSlugs],
    ["/matches/[id]", matchIds],
    ["/coaches/[id]", new Set()],
    ["/players/[id]", new Set()],
    ["/stats/[slug]", new Set(["u14-cairo-finals"])],
]);

// Form pages excluded by policy (src/lib/sitemap-paths.ts FORM_PAGE_PATHS).
const formPaths = new Set([
    "/register",
    "/register/academy",
    "/register/return-to-basket",
    "/register/venue",
    "/opportunities/post",
]);

// Legacy redirects (src/lib/legacy-redirects.ts).
const legacyRedirects = [
    { source: "/competitions/premier-league-men", destination: "/competitions/premier-men" },
    { source: "/zones/cairo", destination: "/zones" },
    { source: "/register/venue-academy", destination: "/register/venue" },
    { source: "/register/back-to-basketball", destination: "/register/return-to-basket" },
];

// ---------------------------------------------------------------------------
// Sitemap paths + built routes
// ---------------------------------------------------------------------------

const locPaths = (xml) =>
    [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => {
        try {
            return new URL(match[1]).pathname;
        } catch {
            return match[1];
        }
    });

async function loadSitemapPaths() {
    if (sitemapPath) return locPaths(readFileSync(sitemapPath, "utf8"));
    const indexResponse = await fetch(`${httpBase}/sitemap.xml`);
    if (!indexResponse.ok) {
        throw new Error(`sitemap index HTTP ${indexResponse.status}`);
    }
    const indexXml = await indexResponse.text();
    const sectionPaths = locPaths(indexXml).filter((path) =>
        /^\/sitemaps\/sitemap\/\d+\.xml$/.test(path),
    );
    if (sectionPaths.length === 0) return locPaths(indexXml);
    const paths = [];
    for (const sectionPath of sectionPaths) {
        const response = await fetch(`${httpBase}${sectionPath}`);
        if (!response.ok) {
            throw new Error(`sitemap section ${sectionPath} HTTP ${response.status}`);
        }
        paths.push(...locPaths(await response.text()));
    }
    console.log(`Sitemap index: ${sectionPaths.length} sections`);
    return paths;
}

const paths = await loadSitemapPaths();

const manifest = readJson(".next/routes-manifest.json");
const staticRoutes = new Set((manifest.staticRoutes ?? []).map((route) => route.page));
const dynamicRoutes = (manifest.dynamicRoutes ?? []).map((route) => route.page);
const manifestRedirects = (manifest.redirects ?? []).filter((route) => !route.internal);

const problems = [];
const counts = new Map();
const seen = new Set();
const sitemapBySection = new Map();

function sectionOf(path) {
    if (path === "/") return "(home)";
    return `/${path.split("/")[1]}`;
}

function opens(path) {
    if (staticRoutes.has(path)) return true;
    for (const pattern of dynamicRoutes) {
        const patternParts = pattern.split("/");
        const pathParts = path.split("/");
        if (patternParts.length !== pathParts.length) continue;
        const params = [];
        let matches = true;
        for (let i = 0; i < patternParts.length; i += 1) {
            if (patternParts[i].startsWith("[")) params.push(pathParts[i]);
            else if (patternParts[i] !== pathParts[i]) {
                matches = false;
                break;
            }
        }
        if (!matches) continue;
        const resolvers = dynamicResolvers.get(pattern);
        if (!resolvers) return false;
        return params.every((param) => resolvers.has(decodeURIComponent(param)));
    }
    return false;
}

for (const path of paths) {
    const section = sectionOf(path);
    counts.set(section, (counts.get(section) ?? 0) + 1);
    if (!sitemapBySection.has(section)) sitemapBySection.set(section, new Set());
    sitemapBySection.get(section).add(path);

    if (seen.has(path)) problems.push(`duplicate sitemap URL: ${path}`);
    seen.add(path);
    if (formPaths.has(path)) problems.push(`form page advertised in sitemap: ${path}`);
    if (!opens(path)) problems.push(`dead sitemap URL (no openable page): ${path}`);
}

for (const redirect of legacyRedirects) {
    if (seen.has(redirect.source)) {
        problems.push(
            `legacy URL advertised in sitemap instead of redirecting: ${redirect.source}`,
        );
    }
    const built = manifestRedirects.find((route) => route.source === redirect.source);
    if (!built) {
        problems.push(`legacy redirect missing from build: ${redirect.source}`);
    } else if (built.destination !== redirect.destination || built.statusCode !== 308) {
        problems.push(
            `legacy redirect wrong in build: ${redirect.source} -> ${built.destination} (${built.statusCode})`,
        );
    }
    if (!opens(redirect.destination)) {
        problems.push(
            `legacy redirect destination does not open: ${redirect.source} -> ${redirect.destination}`,
        );
    }
}

// Completeness: sections built 1:1 from a dataset set must match it exactly.
function checkSection(section, prefix, expectedSlugs) {
    const advertised = new Set(
        [...(sitemapBySection.get(section) ?? [])]
            // The section listing page itself (/clubs) is not a detail page.
            .filter((path) => path.startsWith(prefix))
            .map((path) => decodeURIComponent(path.slice(prefix.length))),
    );
    const missing = [...expectedSlugs].filter((slug) => !advertised.has(slug));
    const extra = [...advertised].filter((slug) => !expectedSlugs.has(slug));
    if (missing.length > 0) {
        problems.push(
            `${section}: ${missing.length} dataset pages missing from sitemap (e.g. ${missing.slice(0, 3).join(", ")})`,
        );
    }
    if (extra.length > 0) {
        problems.push(
            `${section}: ${extra.length} sitemap URLs not in dataset (e.g. ${extra.slice(0, 3).join(", ")})`,
        );
    }
}

checkSection("/clubs", "/clubs/", recordedClubSlugs);
checkSection("/teams", "/teams/", teamSlugs);
checkSection("/venues", "/venues/", venueSlugs);
checkSection("/news", "/news/", newsSlugs);

// ---------------------------------------------------------------------------
// Optional HTTP pass against a local server
// ---------------------------------------------------------------------------

async function httpPass(baseUrl, sample) {
    const base = baseUrl.replace(/\/$/, "");
    let toCheck = paths;
    if (sample && sample < paths.length) {
        const stride = paths.length / sample;
        const picked = new Set();
        for (let i = 0; i < sample; i += 1) picked.add(paths[Math.floor(i * stride)]);
        // Static pages are few and cheap: always include them all.
        for (const path of paths) if (staticRoutes.has(path)) picked.add(path);
        toCheck = [...picked];
    }

    const failures = [];
    let cursor = 0;
    async function worker() {
        while (cursor < toCheck.length) {
            const path = toCheck[cursor];
            cursor += 1;
            try {
                const response = await fetch(`${base}${path}`, { redirect: "manual" });
                await response.arrayBuffer();
                if (response.status !== 200) {
                    failures.push(`HTTP ${response.status}: ${path}`);
                }
            } catch (error) {
                failures.push(`HTTP error for ${path}: ${error.message}`);
            }
        }
    }
    await Promise.all(Array.from({ length: 16 }, worker));

    for (const redirect of legacyRedirects) {
        try {
            const response = await fetch(`${base}${redirect.source}`, { redirect: "manual" });
            await response.arrayBuffer();
            const location = response.headers.get("location") ?? "";
            const locationPath = location.startsWith("http")
                ? new URL(location).pathname
                : location;
            if (response.status !== 308 || locationPath !== redirect.destination) {
                failures.push(
                    `legacy redirect HTTP check failed: ${redirect.source} -> ${response.status} ${location}`,
                );
            }
        } catch (error) {
            failures.push(`legacy redirect HTTP error for ${redirect.source}: ${error.message}`);
        }
    }

    console.log(
        `HTTP pass: checked ${toCheck.length} sitemap paths + ${legacyRedirects.length} legacy redirects against ${base}`,
    );
    return failures;
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

console.log(`Sitemap audit (local build + imported data): ${paths.length} URLs`);
for (const [section, count] of [...counts.entries()].sort()) {
    console.log(`  ${section}: ${count}`);
}

let httpFailures = [];
if (httpBase) {
    const sample = Number(argValue("--sample")) || undefined;
    httpFailures = await httpPass(httpBase, sample);
}

const allProblems = [...problems, ...httpFailures];
if (allProblems.length > 0) {
    console.error(`\nFAILED with ${allProblems.length} problem(s):`);
    for (const problem of allProblems.slice(0, 50)) console.error(`  - ${problem}`);
    if (allProblems.length > 50) console.error(`  ... and ${allProblems.length - 50} more`);
    process.exit(1);
}

console.log(
    "\nOK: zero dead sitemap URLs, no duplicates, no form pages, " +
        "legacy redirects permanent with openable destinations.",
);
