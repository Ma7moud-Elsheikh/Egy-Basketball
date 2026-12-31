import { revalidateTag } from "next/cache";

import { hasDatabaseUrl } from "@/db/index";
import { authorizeAdminRequest, isSameOriginRequest } from "@/lib/admin/auth";
import {
    BANNERS_CACHE_TAG,
    STATS_CACHE_TAG,
    loadAttendanceFromDb,
    loadBannerOverridesFromDb,
    loadStatsPagesFromDb,
    saveAttendanceToDb,
    saveBannerOverridesToDb,
    saveStatsPagesToDb,
    type AttendanceEntry,
} from "@/lib/server/content";
import { validateStatsPage, type StatsPage } from "@/lib/stats-pages";

// Dashboard content that used to be localStorage-only: stats pages,
// banner overrides, weekly attendance.
//   GET  -> { configured, statsPages, banners, attendance } (nulls when
//           the tables do not exist yet — run `npm run db:push`)
//   PUT  { kind: "stats" | "banners" | "attendance", data } -> replace all

const NO_STORE = { "Cache-Control": "no-store" } as const;
const MAX_BODY_BYTES = 4_000_000;

function json(body: unknown, status = 200) {
    return Response.json(body, { status, headers: NO_STORE });
}

function gate(request: Request): Response | null {
    if (!isSameOriginRequest(request.headers)) {
        return json({ error: "طلب غير مسموح من مصدر مختلف." }, 403);
    }
    const verdict = authorizeAdminRequest(request.headers.get("cookie"));
    if (!verdict.ok) return json({ error: verdict.error }, verdict.status);
    return null;
}

export async function GET(request: Request) {
    const blocked = gate(request);
    if (blocked) return blocked;
    if (!hasDatabaseUrl()) {
        return json({ configured: false, statsPages: null, banners: null, attendance: null });
    }
    const [statsPages, banners, attendance] = await Promise.all([
        loadStatsPagesFromDb(),
        loadBannerOverridesFromDb(),
        loadAttendanceFromDb(),
    ]);
    return json({ configured: true, statsPages, banners, attendance });
}

export async function PUT(request: Request) {
    const blocked = gate(request);
    if (blocked) return blocked;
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
    const { kind, data } = body as { kind?: unknown; data?: unknown };
    try {
        if (kind === "stats") {
            if (!Array.isArray(data)) return json({ error: "بيانات إحصائيات غير صالحة." }, 400);
            const pages = data as StatsPage[];
            for (const page of pages) {
                const problem = validateStatsPage(page);
                if (problem) return json({ error: problem }, 400);
            }
            const slugs = new Set(pages.map((page) => page.slug));
            if (slugs.size !== pages.length) {
                return json({ error: "فيه رابط مختصر مكرر بين صفحات الإحصائيات." }, 400);
            }
            await saveStatsPagesToDb(pages);
            revalidateTag(STATS_CACHE_TAG, { expire: 0 });
        } else if (kind === "banners") {
            if (typeof data !== "object" || data === null || Array.isArray(data)) {
                return json({ error: "بيانات بانرات غير صالحة." }, 400);
            }
            const overrides = data as Record<string, string>;
            for (const [key, value] of Object.entries(overrides)) {
                if (!/^(zone|service):.+/.test(key) || typeof value !== "string") {
                    return json({ error: "مفتاح بانر غير صالح." }, 400);
                }
            }
            await saveBannerOverridesToDb(overrides);
            revalidateTag(BANNERS_CACHE_TAG, { expire: 0 });
        } else if (kind === "attendance") {
            if (!Array.isArray(data)) return json({ error: "بيانات حضور غير صالحة." }, 400);
            await saveAttendanceToDb(data as AttendanceEntry[]);
        } else {
            return json({ error: "نوع محتوى غير معروف." }, 400);
        }
        return json({ ok: true });
    } catch (error) {
        console.error(
            "admin content save failed",
            error instanceof Error ? error.name : "UnknownError",
        );
        return json(
            {
                error:
                    "تعذّر الحفظ في قاعدة البيانات. لو دي أول مرة، غالبًا الجداول الجديدة لسه ما اتعملتش — شغّل npm run db:push وبعدين حاول تاني. لم يُحفظ أي تعديل.",
            },
            502,
        );
    }
}
