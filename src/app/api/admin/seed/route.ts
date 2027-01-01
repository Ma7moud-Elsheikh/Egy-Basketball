import { authorizeAdminRequestFull } from "@/lib/admin/session-store";
import { logSafeError } from "@/lib/server/safe-log";
import {
    getAdminDbPort,
    isTransientDbError,
    loadAdminFromDbCached,
    loadAdminLiteFromDbCached,
} from "@/lib/admin/db-repository";
import { getAdminSeed } from "@/lib/data";

// Admin dashboard dataset + mode announcement.
//
//   DATABASE_URL set   → { mode: "database", dataset, activity }
//                        read from Neon; the UI writes back through
//                        /api/admin/entities and keeps NO local overlay.
//   DATABASE_URL unset → { mode: "local", dataset, activity: [] }
//                        the imported snapshot; the UI overlays edits in
//                        localStorage exactly as before, with a clear
//                        local-mode warning.
//
// If DATABASE_URL is set but the database cannot be read, this answers
// 502 instead of silently falling back to local data: an admin must
// never edit a snapshot believing it is the real database.
//
// Transfer guard: repeat opens are served from the in-process cache
// in db-repository.ts (one full pull is ~5.5 MB of Neon transfer,
// narrow columns); ?force=1 — the dashboard's "إعادة جلب البيانات"
// button — always pulls for real. Writes through /api/admin/entities
// patch the cached copy in place, and a failed pull is never cached
// or masked
// by a stale copy. Permanent failures (quota/auth/missing tables)
// fail fast instead of re-pulling the dataset 3 times, and the 502
// body carries `retryable` so the client does not auto-retry them.
//
// Protected by the admin gate: src/proxy.ts checks the session first,
// and this handler re-checks it (defense in depth) so the endpoint
// stays locked even if the proxy matcher ever changes. When
// ADMIN_PASSWORD / ADMIN_SESSION_SECRET are not configured it answers
// 503 — never open. See docs/ADMIN_SECURITY.md.

export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: Request) {
    const verdict = await authorizeAdminRequestFull(request.headers.get("cookie"));
    if (!verdict.ok) {
        return Response.json(
            { error: verdict.error },
            { status: verdict.status, headers: NO_STORE },
        );
    }

    const port = getAdminDbPort();
    if (!port) {
        return Response.json(
            { mode: "local", dataset: await getAdminSeed(), activity: [] },
            { headers: NO_STORE },
        );
    }

    const params = new URL(request.url).searchParams;
    const force = params.get("force") === "1";
    // Lite seed (Stage 4, default): reference collections + counts only
    // (~0.9 MB); matches/participations/news load page by page through
    // /api/admin/list. ?full=1 keeps the old whole-dataset pull for the
    // screens that genuinely need it, on demand.
    if (params.get("full") !== "1") {
        try {
            const lite = await loadAdminLiteFromDbCached(port, { force });
            const isEmpty = Object.values(lite.counts).every((value) => value === 0);
            return Response.json(
                {
                    mode: "database",
                    lite: true,
                    dataset: lite.dataset,
                    activity: lite.activity,
                    counts: lite.counts,
                    matchStatusCounts: lite.matchStatusCounts,
                    newsCategoryCounts: lite.newsCategoryCounts,
                    matchesByMonth: lite.matchesByMonth,
                    ...(isEmpty
                        ? {
                              warning:
                                  "قاعدة البيانات متصلة لكنها فارغة تمامًا — غالبًا لم يتم تشغيل التهيئة والبذر بعد (npm run db:setup).",
                          }
                        : {}),
                },
                { headers: NO_STORE },
            );
        } catch (error) {
            logSafeError("admin lite seed database read failed", error);
            return Response.json(
                { error: describeDbFailure(error), retryable: isTransientDbError(error) },
                { status: 502, headers: NO_STORE },
            );
        }
    }
    try {
        const { dataset, activity } = await loadAdminFromDbCached(port, { force });
        const isEmpty = Object.values(dataset).every((items) => items.length === 0);
        return Response.json(
            {
                mode: "database",
                dataset,
                activity,
                ...(isEmpty
                    ? {
                          warning:
                              "قاعدة البيانات متصلة لكنها فارغة تمامًا — غالبًا لم يتم تشغيل التهيئة والبذر بعد (npm run db:setup).",
                      }
                    : {}),
            },
            { headers: NO_STORE },
        );
    } catch (error) {
        // Never echo the raw error: it can carry connection details.
        // Classify it into an honest, actionable Arabic message instead.
        logSafeError("admin seed database read failed", error);
        return Response.json(
            { error: describeDbFailure(error), retryable: isTransientDbError(error) },
            { status: 502, headers: NO_STORE },
        );
    }
}

function describeDbFailure(error: unknown): string {
    const text =
        error instanceof Error
            ? `${error.name} ${error.message} ${(error as { code?: string }).code ?? ""}`
            : "";
    if (/quota|data transfer|exceeded[^.]*limit|payment required/i.test(text)) {
        return "قاعدة البيانات رفضت القراءة لأن حصة نقل البيانات الشهرية خلصت (Neon). البيانات مش هتتحمل لحد ما الحصة تتجدد أو الخطة تترقى — إعادة المحاولة دلوقتي مش هتفيد. لم نرجع للبيانات المحلية حتى لا تعدّل نسخة وهمية.";
    }
    if (/42P01|does not exist|relation/i.test(text)) {
        return "قاعدة البيانات متصلة لكن فيه جداول ناقصة. شغّل npm run db:migrate من جهازك لإنشاء الجداول الجديدة، وبعدين دوس إعادة المحاولة. لم نرجع للبيانات المحلية حتى لا تعدّل نسخة وهمية.";
    }
    if (/28P01|password authentication|authentication failed/i.test(text)) {
        return "قاعدة البيانات رفضت تسجيل الدخول — غالبًا كلمة سر الاتصال اتغيرت. راجع DATABASE_URL في إعدادات الاستضافة وحاول مرة أخرى. لم نرجع للبيانات المحلية حتى لا تعدّل نسخة وهمية.";
    }
    if (/timeout|timed out|ETIMEDOUT|ECONNRESET|fetch failed|network/i.test(text)) {
        return "قاعدة البيانات ما ردتش في الوقت المسموح بعد 3 محاولات — ممكن تكون نايمة وبتقوم أو الاتصال متقطع. استنى ثواني ودوس إعادة المحاولة. لم نرجع للبيانات المحلية حتى لا تعدّل نسخة وهمية.";
    }
    // Permanent/unknown failures are no longer retried 3 times (each
    // attempt re-pulled the whole dataset), so do not claim they were.
    return "قاعدة البيانات مهيأة لكن تعذّرت قراءتها. لم نرجع للبيانات المحلية حتى لا تعدّل نسخة وهمية — راجع اتصال قاعدة البيانات وحاول مرة أخرى.";
}
