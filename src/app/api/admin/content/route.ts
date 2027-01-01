import { revalidatePath, revalidateTag } from "next/cache";

import { hasDatabaseUrl } from "@/db/index";
import { isSameOriginRequest } from "@/lib/admin/auth";
import { authorizeAdminRequestFull, writeAuditEntry } from "@/lib/admin/session-store";
import { logSafeError } from "@/lib/server/safe-log";
import {
    BANNERS_CACHE_TAG,
    STATS_CACHE_TAG,
    claimContentRevision,
    loadAttendanceFromDb,
    loadBannerOverridesFromDb,
    loadContentRevisions,
    loadStatsPagesFromDb,
    saveAttendanceToDb,
    saveBannerOverridesToDb,
    saveStatsPagesToDb,
    type ContentKind,
} from "@/lib/server/content";
import { validateAttendance, validateBanners } from "@/lib/server/content-validation";
import { BANNER_REVALIDATE_PATHS } from "@/lib/banner-slots";
import { normalizeStatsPages, validateStatsPages, type StatsPage } from "@/lib/stats-pages";

// Dashboard content that used to be localStorage-only: stats pages,
// banner overrides, weekly attendance.
//   GET  -> { configured, statsPages, banners, attendance, revisions }
//           (nulls when the tables do not exist yet — run
//           `npm run db:migrate`)
//   PUT  { kind, data, expectedRevision } -> replace all, but only
//           while the collection revision is still the one the caller
//           read (optimistic lock against stale-tab overwrites).
//           Every kind is fully validated server-side (Stage 3).

const NO_STORE = { "Cache-Control": "no-store" } as const;
const MAX_BODY_BYTES = 4_000_000;

function json(body: unknown, status = 200) {
    return Response.json(body, { status, headers: NO_STORE });
}

async function gate(
    request: Request,
): Promise<{ response: Response } | { actor: string; uid: string | null }> {
    if (!isSameOriginRequest(request.headers)) {
        return { response: json({ error: "طلب غير مسموح من مصدر مختلف." }, 403) };
    }
    const verdict = await authorizeAdminRequestFull(request.headers.get("cookie"));
    if (!verdict.ok) return { response: json({ error: verdict.error }, verdict.status) };
    return { actor: verdict.actor, uid: verdict.uid };
}

export async function GET(request: Request) {
    const gated = await gate(request);
    if ("response" in gated) return gated.response;
    if (!hasDatabaseUrl()) {
        return json({
            configured: false,
            statsPages: null,
            banners: null,
            attendance: null,
            revisions: null,
        });
    }
    // ?kind= narrows the read to what the calling screen renders:
    // banners/stats/attendance screens each used to pay for all
    // three kinds plus revisions on every open.
    const kind = new URL(request.url).searchParams.get("kind");
    const wanted = (name: ContentKind) => kind === null || kind === name;
    const [statsPages, banners, attendance, revisions] = await Promise.all([
        wanted("stats") ? loadStatsPagesFromDb() : Promise.resolve(null),
        wanted("banners") ? loadBannerOverridesFromDb() : Promise.resolve(null),
        wanted("attendance") ? loadAttendanceFromDb() : Promise.resolve(null),
        loadContentRevisions(),
    ]);
    return json({ configured: true, statsPages, banners, attendance, revisions });
}

export async function PUT(request: Request) {
    const gated = await gate(request);
    if ("response" in gated) return gated.response;
    if (!hasDatabaseUrl()) {
        return json(
            { error: "قاعدة البيانات غير مهيأة على الخادم، فالحفظ محلي على الجهاز فقط." },
            503,
        );
    }
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > MAX_BODY_BYTES) return json({ error: "حجم الطلب أكبر من المسموح." }, 413);
    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return json({ error: "طلب غير صالح." }, 400);
    }
    if (typeof body !== "object" || body === null) {
        return json({ error: "طلب غير صالح." }, 400);
    }
    const { kind, data, expectedRevision } = body as {
        kind?: unknown;
        data?: unknown;
        expectedRevision?: unknown;
    };
    if (kind !== "stats" && kind !== "banners" && kind !== "attendance") {
        return json({ error: "نوع محتوى غير معروف." }, 400);
    }
    // Validate BEFORE claiming the revision, so a refused payload
    // never burns a revision number.
    let save: () => Promise<void>;
    let auditCollection: string;
    let auditLabel: string;
    if (kind === "stats") {
        // Normalize composite row ids BEFORE validating: pages saved
        // by older builds carry ids bloated past the length limit by
        // repeated save/read cycles (see lib/stats-pages.ts), and
        // rejecting them here would lock the admin out of saving at
        // all. Malformed shapes pass through untouched for the
        // validator to refuse.
        const pages = normalizeStatsPages(data as StatsPage[]);
        const problem = validateStatsPages(pages);
        if (problem) return json({ error: problem }, 400);
        save = () => saveStatsPagesToDb(pages);
        auditCollection = "statsPages";
        auditLabel = `حفظ صفحات الإحصائيات (${pages.length})`;
    } else if (kind === "banners") {
        const validated = validateBanners(data);
        if (!validated.ok) return json({ error: validated.error }, 400);
        save = () => saveBannerOverridesToDb(validated.value);
        auditCollection = "bannerOverrides";
        auditLabel = "حفظ بانرات المناطق والخدمات";
    } else {
        const validated = validateAttendance(data);
        if (!validated.ok) return json({ error: validated.error }, 400);
        save = () => saveAttendanceToDb(validated.value);
        auditCollection = "weeklyAttendance";
        auditLabel = "حفظ حضور الأسبوع";
    }
    try {
        // Optimistic lock. When the revisions table exists the caller
        // MUST present the revision it read; null revisions mean the
        // migration has not run yet, and only then is the old
        // unlocked save allowed (the UI banner says to migrate).
        const revisions = await loadContentRevisions();
        let revision: number | null = null;
        if (revisions !== null) {
            if (
                typeof expectedRevision !== "number" ||
                !Number.isInteger(expectedRevision) ||
                expectedRevision < 1
            ) {
                return json(
                    {
                        error: "طلب الحفظ ناقص رقم نسخة المحتوى، فاترفض حمايةً من الكتابة فوق تعديل أحدث. حدّث الصفحة وحاول تاني.",
                    },
                    400,
                );
            }
            const claim = await claimContentRevision(kind as ContentKind, expectedRevision);
            if (!claim.ok) {
                return json(
                    {
                        error:
                            claim.reason === "stale"
                                ? "المحتوى ده اتعدّل من تبويب أو جهاز تاني بعد ما فتحته، فالحفظ اترفض عشان ما يضيعش التعديل الأحدث. حدّث الصفحة وراجع البيانات الحالية ثم حاول تاني."
                                : "تعذّر التحقق من نسخة المحتوى في قاعدة البيانات، فلم يُحفظ أي تعديل. حاول مرة أخرى.",
                    },
                    claim.reason === "stale" ? 409 : 502,
                );
            }
            revision = claim.revision;
        }
        await save();
        await writeAuditEntry({
            actor: gated.actor,
            actorId: gated.uid,
            action: "update",
            collection: auditCollection,
            entityId: null,
            label: auditLabel,
        });
        if (kind === "stats") {
            revalidateTag(STATS_CACHE_TAG, { expire: 0 });
            // Clear any cached 404/list entry for stats pages too.
            revalidatePath("/stats");
            revalidatePath("/stats/[slug]", "page");
        }
        if (kind === "banners") {
            revalidateTag(BANNERS_CACHE_TAG, { expire: 0 });
            // Every placement path from the slot registry: home and
            // zone cards plus each service destination page header.
            for (const path of BANNER_REVALIDATE_PATHS) revalidatePath(path);
            // The public JSON the client banner component fetches:
            // without this, a CDN-cached empty answer outlived the save.
            revalidatePath("/api/content/banners");
        }
        return json({ ok: true, revision });
    } catch (error) {
        logSafeError("admin content save failed", error);
        return json(
            {
                error: "تعذّر الحفظ في قاعدة البيانات. لو دي أول مرة، غالبًا الجداول الجديدة لسه ما اتعملتش — شغّل npm run db:migrate وبعدين حاول تاني. لم يُحفظ أي تعديل.",
            },
            502,
        );
    }
}
