import { authorizeAdminRequest } from "@/lib/admin/auth";
import { getAdminDbPort, loadAdminFromDb } from "@/lib/admin/db-repository";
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
// Protected by the admin gate: src/proxy.ts checks the session first,
// and this handler re-checks it (defense in depth) so the endpoint
// stays locked even if the proxy matcher ever changes. When
// ADMIN_PASSWORD / ADMIN_SESSION_SECRET are not configured it answers
// 503 — never open. See docs/ADMIN_SECURITY.md.

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: Request) {
    const verdict = authorizeAdminRequest(request.headers.get("cookie"));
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

    try {
        const { dataset, activity } = await loadAdminFromDb(port);
        const isEmpty = Object.values(dataset).every(
            (items) => items.length === 0,
        );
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
    } catch {
        // Never echo the raw error: it can carry connection details.
        console.error("admin seed database read failed");
        return Response.json(
            {
                error:
                    "قاعدة البيانات مهيأة لكن تعذّرت قراءتها. لم نرجع للبيانات المحلية حتى لا تعدّل نسخة وهمية — راجع اتصال قاعدة البيانات وحاول مرة أخرى.",
            },
            { status: 502, headers: NO_STORE },
        );
    }
}
