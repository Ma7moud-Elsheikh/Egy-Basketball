import { authorizeAdminRequest } from "@/lib/admin/auth";
import { getAdminSeed } from "@/lib/data";

// Admin dashboard seed: the current dataset the dashboard overlays its
// local edits on (see src/lib/admin/repository.ts).
//
// Protected by the admin gate: src/proxy.ts checks the session first,
// and this handler re-checks it (defense in depth) so the endpoint
// stays locked even if the proxy matcher ever changes. When
// ADMIN_PASSWORD / ADMIN_SESSION_SECRET are not configured it answers
// 503 — never open. See docs/ADMIN_SECURITY.md.

export async function GET(request: Request) {
    const verdict = authorizeAdminRequest(request.headers.get("cookie"));
    if (!verdict.ok) {
        return Response.json(
            { error: verdict.error },
            { status: verdict.status, headers: { "Cache-Control": "no-store" } },
        );
    }
    return Response.json(await getAdminSeed(), {
        headers: { "Cache-Control": "no-store" },
    });
}
