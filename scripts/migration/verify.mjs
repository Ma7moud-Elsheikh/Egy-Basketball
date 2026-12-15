// Phase 2 numeric verification: computed/published standings cross-checks.
//
// Reads only the JSON produced by extract-batch1.mjs (no network). Every
// mismatch is recorded in docs/migration/DISCREPANCIES.md — client data is
// never silently "fixed" here.
//
// Usage: node scripts/migration/verify.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { IMPORTED_DIR, REPORTS_DIR, normalizeName, writeText } from "./lib.mjs";

const read = (name) => JSON.parse(readFileSync(join(IMPORTED_DIR, name), "utf8"));
const published = read("published-standings.json");
const aggregate = read("aggregate-extracts.json");
const matches = read("matches.json");
const teams = read("teams.json");
const groups = read("groups.json");
const participations = read("participations.json");
const sourceRefs = read("source-refs.json");
const stageExtracts = (() => { try { return read("stage-extracts.json"); } catch { return { stages: [], unparsed: [] }; } })();
const clubExtracts = (() => { try { return read("club-extracts.json"); } catch { return { clubs: [], candidateClubMerges: [], unparsed: [] }; } })();
const meta = (() => { try { return read("meta.json"); } catch { return {}; } })();
const teamName = new Map(teams.map((team) => [team.id, team.name]));

const findings = [];
const add = (section, text) => findings.push({ section, text });

// 1) Internal consistency of every published table.
let tablesChecked = 0;
for (const table of published) {
    tablesChecked += 1;
    const label = `${table.competitionSlug} — ${table.heading}`;
    let sumWon = 0;
    let sumLost = 0;
    let sumScored = 0;
    let sumConceded = 0;
    for (const row of table.rows) {
        if ([row.played, row.won, row.lost].includes(null)) continue;
        sumWon += row.won;
        sumLost += row.lost;
        sumScored += row.scored ?? 0;
        sumConceded += row.conceded ?? 0;
        if (row.played !== row.won + row.lost) {
            add("اتساق داخلي", `${label}: ${row.teamName} لعب ${row.played} ≠ فوز ${row.won} + خسارة ${row.lost}`);
        }
        if (row.diff !== null && row.scored !== null && row.conceded !== null && row.diff !== row.scored - row.conceded) {
            add("اتساق داخلي", `${label}: ${row.teamName} الفارق ${row.diff} ≠ له ${row.scored} - عليه ${row.conceded}`);
        }
        const expectedPoints = 2 * row.won + row.lost;
        if (row.points !== null && row.points !== expectedPoints) {
            add(
                "اتساق داخلي",
                `${label}: ${row.teamName} النقاط ${row.points} ≠ 2×${row.won}+${row.lost}=${expectedPoints} (قد يكون انسحابًا بنقاط 0)`,
            );
        }
    }
    const isCrossGroup = table.heading.includes("أصحاب المركز");
    if (!isCrossGroup && sumWon !== sumLost) {
        add("اتساق داخلي", `${label}: مجموع الفوز ${sumWon} ≠ مجموع الخسارة ${sumLost}`);
    }
    const hasScores = table.rows.some((row) => row.scored !== null);
    if (!isCrossGroup && hasScores && sumScored !== sumConceded) {
        add("اتساق داخلي", `${label}: مجموع «له» ${sumScored} ≠ مجموع «عليه» ${sumConceded}`);
    }
    // Rank order should be non-increasing in points.
    for (let i = 1; i < table.rows.length; i += 1) {
        if ((table.rows[i].points ?? 0) > (table.rows[i - 1].points ?? 0)) {
            add(
                "اتساق داخلي",
                `${label}: الترتيب غير متناقص بالنقاط عند ${table.rows[i].teamName} (${table.rows[i].points} بعد ${table.rows[i - 1].points})`,
            );
        }
    }
}

// 2) Same table republished on the aggregate standings page vs competition page.
const aggregateStandings = aggregate.find((page) => page.sourcePath === "/p/standings.html");
let crossChecked = 0;
for (const table of published) {
    const stripDates = (heading) => normalizeName(heading.replace(/\([^)]*\)/g, ""));
    const twin = aggregateStandings?.tables.find(
        (candidate) => stripDates(candidate.heading) === stripDates(table.heading),
    );
    if (twin && twin.heading !== table.heading) {
        add(
            "تعارض بين الصفحات",
            `${stripDates(table.heading)}: عنوان الجدول في صفحة البطولة «${table.heading}» مقابل «${twin.heading}» في صفحة الترتيب العامة (تاريخ تحديث مختلف)`,
        );
    }
    if (!twin) continue;
    crossChecked += 1;
    const twinByTeam = new Map(twin.rows.map((row) => [normalizeName(row.teamName), row]));
    for (const row of table.rows) {
        const other = twinByTeam.get(normalizeName(row.teamName));
        if (!other) {
            add("تعارض بين الصفحات", `${table.heading}: ${row.teamName} موجود في صفحة البطولة وغائب عن صفحة الترتيب العامة`);
            continue;
        }
        for (const field of ["played", "won", "lost", "scored", "conceded", "points"]) {
            if (row[field] !== other[field]) {
                add(
                    "تعارض بين الصفحات",
                    `${table.heading}: ${row.teamName} — ${field} في صفحة البطولة ${row[field]} مقابل ${other[field]} في صفحة الترتيب العامة`,
                );
            }
        }
    }
}

// 3) Computed-from-matches coverage vs published played counts, per group.
const coverage = [];
for (const group of groups) {
    const groupTeams = participations.filter((p) => p.groupId === group.id).map((p) => p.teamId);
    if (groupTeams.length === 0) continue;
    const finished = matches.filter(
        (match) => match.groupId === group.id && ["finished", "forfeit", "awarded"].includes(match.status),
    );
    const table = published.find(
        (candidate) =>
            candidate.groupId === group.id ||
            (!candidate.groupId &&
                (group.name === candidate.heading ||
                    (group.id.includes(candidate.competitionSlug) && candidate.heading === group.name))),
    );
    const publishedPlayed = table ? table.rows.reduce((sum, row) => sum + (row.played ?? 0), 0) / 2 : null;
    coverage.push({
        group: table?.heading ?? group.name,
        teams: groupTeams.length,
        extractedFinished: finished.length,
        publishedMatches: publishedPlayed,
    });
    if (publishedPlayed !== null && finished.length < publishedPlayed) {
        add(
            "تغطية مباريات ناقصة",
            `${table.heading}: الجدول المنشور مبني على ${publishedPlayed} مباراة، والمستخرج ${finished.length} مباراة منتهية فقط — الحساب الكامل من المباريات غير ممكن بعد لهذه المجموعة`,
        );
    }
    if (publishedPlayed !== null && finished.length > publishedPlayed) {
        add(
            "تغطية مباريات ناقصة",
            `${table.heading}: المستخرج ${finished.length} مباراة منتهية، أكثر من ${publishedPlayed} في الجدول المنشور — الجدول المنشور أقدم من آخر النتائج على صفحات المراحل`,
        );
    }
    if (publishedPlayed !== null && finished.length === publishedPlayed) {
        // Full coverage: computed table must equal the published one.
        const computed = new Map(
            groupTeams.map((teamId) => [teamId, { played: 0, won: 0, lost: 0, scored: 0, conceded: 0, points: 0 }]),
        );
        for (const match of finished) {
            const home = computed.get(match.homeTeamId);
            const away = computed.get(match.awayTeamId);
            if (!home || !away) continue;
            home.played += 1;
            away.played += 1;
            home.scored += match.homeScore;
            home.conceded += match.awayScore;
            away.scored += match.awayScore;
            away.conceded += match.homeScore;
            const homeWon = match.homeScore > match.awayScore;
            home.won += homeWon ? 1 : 0;
            home.lost += homeWon ? 0 : 1;
            away.won += homeWon ? 0 : 1;
            away.lost += homeWon ? 1 : 0;
            home.points += homeWon ? 2 : match.status === "forfeit" && match.forfeitedByTeamId === match.homeTeamId ? 0 : 1;
            away.points += homeWon ? (match.status === "forfeit" && match.forfeitedByTeamId === match.awayTeamId ? 0 : 1) : 2;
        }
        let groupMismatches = 0;
        for (const row of table.rows) {
            const entry = [...computed.entries()].find(
                ([teamId]) => normalizeName(teamName.get(teamId) ?? "") === normalizeName(row.teamName),
            );
            if (!entry) continue;
            const [, value] = entry;
            for (const field of ["played", "won", "lost", "scored", "conceded", "points"]) {
                if (row[field] === null) continue; // stage tables publish no له/عليه
                if (value[field] !== row[field]) {
                    groupMismatches += 1;
                    add(
                        "محسوب مقابل منشور",
                        `${table.heading}: ${row.teamName} — ${field} محسوب ${value[field]} مقابل منشور ${row[field]}`,
                    );
                }
            }
        }
        if (groupMismatches === 0) {
            add(
                "محسوب مقابل منشور",
                `${table.heading}: تطابق كامل — الجدول المحسوب من ${finished.length} مباراة مستخرجة يطابق الجدول المنشور رقمًا برقم`,
            );
        }
    }
}

// 4) Known-example checks: homepage excerpt freshness + Super Cup score.
const homepage = aggregate.find((page) => page.sourcePath === "/");
const homepageTable = homepage?.tables[0];
if (homepageTable) {
    add(
        "ملاحظات موثقة",
        `جدول الرئيسية المختصر (${homepageTable.rows.length} صفوف: ${homepageTable.rows.map((row) => row.teamName).join("، ")}) ` +
            `لا يطابق أي جدول كامل في صفحة الترتيب العامة — يُراجع تاريخه (معروف مسبقًا أنه واقف عند 2026-11-27)`,
    );
}
const superMentions = [];
for (const page of aggregate) {
    for (const card of page.cards) {
        if ([card.home, card.away].some((name) => name.includes("الزمالك")) && card.homeScore !== null) {
            superMentions.push(`${page.sourcePath}: ${card.home} ${card.homeScore}-${card.awayScore} ${card.away}`);
        }
    }
}
add(
    "ملاحظات موثقة",
    superMentions.length > 0
        ? `نتيجة السوبر كما ظهرت في الصفحات المستخرجة: ${superMentions.join("؛ ")}`
        : "نتيجة السوبر (الأهلي × الزمالك) غير موجودة في كروت الصفحات المستخرجة في هذه الدفعة؛ التعارض المعروف مسبقًا (76-100 في الهيدر مقابل 77-100 في الأخبار) يحتاج استخراج صفحة المباراة/الخبر للتأكيد الرقمي",
);

for (const conflict of sourceRefs.matchConflicts ?? []) {
    add(
        "تعارض نتيجة مباراة بين الصفحات",
        `${conflict.key} في ${conflict.sourcePath}: ${conflict.stageCard.home} ${conflict.stageCard.homeScore}-${conflict.stageCard.awayScore} ${conflict.stageCard.away} مقابل المسجل سابقًا ${conflict.existing.home} ${conflict.existing.homeScore}-${conflict.existing.awayScore} ${conflict.existing.away} (${conflict.existing.sourceUrl})`,
    );
}
for (const page of stageExtracts.unparsed ?? []) {
    add("صفحات مراحل غير مستخرجة", `${page.path} — ${page.title}: ${page.reason}`);
}
for (const page of clubExtracts.unparsed ?? []) {
    add("صفحات دفعة 3 غير مستخرجة", `${page.path}${page.title ? ` — ${page.title}` : ""}: ${page.reason}`);
}
for (const candidate of clubExtracts.candidateClubMerges ?? []) {
    add(
        "أندية مرشحة للدمج (لم تُدمج)",
        `«${candidate.name}» موجود بأكثر من رابط نادي: ${candidate.slugs.join("، ")} — الدمج يحتاج قرارًا بشريًا`,
    );
}
if (meta.batch3) {
    add(
        "ملاحظات موثقة",
        `دفعة 3: النتائج التفصيلية لبطولات الكبار موجودة على موقع العميل للجولات الحديثة فقط (صفحات الفرق تنص على ذلك صراحة: الجدول يشمل كل المباريات، والتفاصيل للمسجل فقط)؛ ` +
            `لذلك تبقى جداول كبار منشورة غير قابلة للتحقق الكامل من مباريات تفصيلية مهما اكتمل الاستخراج من النتائج/المباريات/الفرق. ` +
            `أضيفت ${meta.batch3.addedMatches} مباراة جديدة في الدفعة، وربطت ${meta.batch3.linkedTeamsToClubs} سجلات فرق بأنديتها.`,
    );
}

const sections = [...new Set(findings.map((finding) => finding.section))];
const body = sections
    .map((section) => {
        const items = findings.filter((finding) => finding.section === section);
        return `## ${section} (${items.length})\n\n${items.map((item) => `- ${item.text}`).join("\n")}`;
    })
    .join("\n\n");
const withTable = coverage.filter((row) => row.publishedMatches !== null);
const fullyVerified = withTable.filter((row) => row.extractedFinished === row.publishedMatches);
const coverageRows = withTable
    .filter((row) => row.extractedFinished !== row.publishedMatches)
    .map(
        (row) =>
            `| ${row.group} | ${row.teams} | ${row.extractedFinished} | ${row.publishedMatches} |`,
    )
    .join("\n");

writeText(
    join(REPORTS_DIR, "DISCREPANCIES.md"),
    `# تقرير التحقق الرقمي والتباينات — مرحلة 2 (دفعة 1 + المراحل + الكبار والأندية)

تاريخ التحقق: ${new Date().toISOString().slice(0, 10)}
جداول منشورة مفحوصة داخليًا: ${tablesChecked} — جداول قورنت بين صفحة البطولة وصفحة الترتيب العامة: ${crossChecked}.
صفحات مراحل مستخرجة: ${stageExtracts.stages?.length ?? 0} — غير مستخرجة: ${stageExtracts.unparsed?.length ?? 0}.
صفحات أندية مستخرجة (دفعة 3): ${clubExtracts.clubs?.length ?? 0} — أندية مرشحة للدمج: ${clubExtracts.candidateClubMerges?.length ?? 0}.
مجموعات لها جدول منشور: ${withTable.length} — تغطية مباريات كاملة قابلة للمقارنة الرقمية: ${fullyVerified.length} — ناقصة/زائدة التغطية: ${withTable.length - fullyVerified.length}.
القاعدة: أي اختلاف يتوثق هنا، ولا تُعدَّل داتا العميل من عندنا.

## مجموعات لم تكتمل تغطيتها الرقمية بعد

| المجموعة | فرق | مباريات منتهية مستخرجة | مباريات الجدول المنشور |
| --- | ---: | ---: | ---: |
${coverageRows}

${body}
`,
);

console.log(`Tables checked: ${tablesChecked}, cross-page compared: ${crossChecked}`);
console.log(`Groups with published table: ${withTable.length}, fully covered: ${fullyVerified.length}`);
console.log(`Findings: ${findings.length}`);
for (const section of sections) {
    console.log(`- ${section}: ${findings.filter((f) => f.section === section).length}`);
}
