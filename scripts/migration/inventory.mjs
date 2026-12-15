// Phase 2, step 1: inventory the five public sitemaps of egybasketball.com.
//
// Usage: node scripts/migration/inventory.mjs [--refresh]
// Writes: src/data/imported/inventory.json + docs/migration/INVENTORY.md
import { join } from "node:path";
import { IMPORTED_DIR, REPORTS_DIR, fetchPage, fetchStats, writeJson, writeText } from "./lib.mjs";

const SITEMAPS = [
    "sitemap-players.xml",
    "sitemap-matches.xml",
    "sitemap-teams.xml",
    "sitemap-news.xml",
    "sitemap-pages.xml",
];

function classify(url) {
    let path = new URL(url).pathname;
    let locale = "ar";
    for (const prefix of ["/alex-en/", "/alex/", "/en/", "/fr/"]) {
        if (path.startsWith(prefix)) {
            locale = prefix.replaceAll("/", "");
            path = `/${path.slice(prefix.length)}`;
            break;
        }
    }
    const base = path.split("/").filter(Boolean).at(-1) ?? "";
    let kind = "other-page";
    if (path === "/" || base === "index.html") kind = "home";
    else if (path.includes("/players/")) kind = "player";
    else if (/^m-\d+\.html$/.test(base)) kind = "match";
    else if (base.startsWith("t-")) kind = "team";
    else if (base.startsWith("club-")) kind = "club";
    else if (base.startsWith("news-") || base.startsWith("en-news-")) kind = "news";
    else if (base.startsWith("c-")) kind = "competition";
    else if (base.startsWith("s-")) kind = "stage-zone";
    else if (/^st-\d+\.html$/.test(base)) kind = "stage";
    else if (base.includes("standings")) kind = "standings-page";
    else if (base.includes("results")) kind = "results-page";
    else if (base.includes("fixtures") || base.includes("schedule")) kind = "fixtures-page";
    return { locale, kind };
}

const indexXml = await fetchPage("/sitemap.xml");
const lastmods = Object.fromEntries(
    [...indexXml.matchAll(/<loc>https:\/\/egybasketball\.com\/(sitemap-[^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)].map(
        (match) => [match[1], match[2]],
    ),
);

const perSitemap = {};
const totals = {};
let grandTotal = 0;

for (const sitemap of SITEMAPS) {
    const xml = await fetchPage(`/${sitemap}`);
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    const counts = {};
    for (const url of urls) {
        const { locale, kind } = classify(url);
        const key = `${kind} (${locale})`;
        counts[key] = (counts[key] ?? 0) + 1;
        totals[key] = (totals[key] ?? 0) + 1;
    }
    perSitemap[sitemap] = { lastmod: lastmods[sitemap] ?? null, total: urls.length, counts };
    grandTotal += urls.length;
    console.log(`${sitemap}: ${urls.length} URLs (lastmod ${lastmods[sitemap] ?? "?"})`);
}

const inventory = {
    generatedAt: new Date().toISOString(),
    source: "https://egybasketball.com/sitemap.xml",
    grandTotal,
    perSitemap,
    totals,
};
writeJson(join(IMPORTED_DIR, "inventory.json"), inventory);

const rows = Object.entries(totals)
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => `| ${key} | ${count.toLocaleString("en-US")} |`)
    .join("\n");
const sitemapRows = SITEMAPS.map(
    (name) =>
        `| ${name} | ${perSitemap[name].total.toLocaleString("en-US")} | ${perSitemap[name].lastmod ?? "-"} |`,
).join("\n");

writeText(
    join(REPORTS_DIR, "INVENTORY.md"),
    `# جرد موقع العميل — egybasketball.com

تاريخ الجرد: ${inventory.generatedAt.slice(0, 10)} — المصدر: الخمس sitemaps العامة.
الطلبات: ${fetchStats.network} من الشبكة، ${fetchStats.cache} من الكاش المحلي.
لم تُطلب أي مسارات محجوبة في robots.txt ‏(/_gen/ و/scripts/ و/docs/).

## الإجمالي: ${grandTotal.toLocaleString("en-US")} رابط

| Sitemap | الروابط | آخر تحديث |
| --- | ---: | --- |
${sitemapRows}

## التصنيف (النوع × اللغة/القسم)

| النوع | العدد |
| --- | ---: |
${rows}

## ملاحظات للحجم

- المباريات والفرق والصفحات بأعداد آلاف: النقل الكامل دفعة واحدة غير عملي
  بطلبات مهذبة؛ النقل مرحلي بالأولوية (كبار قومي أولًا) وبكاش محلي.
- النسخة الإنجليزية مرآة جزئية للعربية (مباريات/فرق/أندية/أخبار)، وقسم
  الإسكندرية مستقل (/alex/ + /alex-en/)، وفيه قسم فرنسي صغير (/fr/).
- اللاعبون: صفحات قليلة نسبيًا؛ لم تُستورد بياناتهم في الدفعة الأولى
  بانتظار قرار محمود (خصوصية القاصرين).
`,
);

console.log(`\nGrand total: ${grandTotal} URLs`);
console.log(`Requests: ${fetchStats.network} network, ${fetchStats.cache} cache`);
