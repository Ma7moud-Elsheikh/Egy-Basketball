import { revalidateTag } from "next/cache";

import { authorizeAdminRequest, isSameOriginRequest } from "@/lib/admin/auth";
import { PUBLIC_DATASET_CACHE_TAG } from "@/lib/data/db-source";
import {
    AdminDbError,
    deleteAdminEntity,
    getAdminDbPort,
    invalidateAdminSeedCache,
    upsertAdminEntity,
    type AdminDbPort,
} from "@/lib/admin/db-repository";
import { isAdminCollection } from "@/lib/admin/entity-schemas";

// Dashboard writes to Neon Postgres (Stage 2).
//
//   PUT    /api/admin/entities { collection, entity, label }
//   DELETE /api/admin/entities { collection, id, label }
//
// Protected like the seed route: proxy session check + authorizeAdminRequest
// re-check here, plus the same-origin check used by login/logout (CSRF
// belt-and-braces on top of SameSite=Lax). Without DATABASE_URL these
// answer 503 — writes NEVER silently fall back to server-side local
// storage; the UI keeps its explicit local-overlay mode instead.

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** Device-upload images travel as data URLs; cap the body well above them. */
const MAX_BODY_BYTES = 4_000_000;

function jsonError(error: string, status: number) {
    return Response.json({ error }, { status, headers: NO_STORE });
}

type Gate =
    | { ok: true; port: AdminDbPort; body: Record<string, unknown> }
    | { ok: false; response: Response };

async function gate(request: Request): Promise<Gate> {
    if (!isSameOriginRequest(request.headers)) {
        return { ok: false, response: jsonError("طلب غير مسموح من مصدر مختلف.", 403) };
    }
    const verdict = authorizeAdminRequest(request.headers.get("cookie"));
    if (!verdict.ok) {
        return { ok: false, response: jsonError(verdict.error, verdict.status) };
    }
    const port = getAdminDbPort();
    if (!port) {
        return {
            ok: false,
            response: jsonError(
                "قاعدة البيانات غير مهيأة على الخادم (DATABASE_URL غير موجود)، فالحفظ بيتم في الوضع المحلي على الجهاز فقط.",
                503,
            ),
        };
    }
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > MAX_BODY_BYTES) {
        return { ok: false, response: jsonError("حجم الطلب أكبر من المسموح.", 413) };
    }
    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return { ok: false, response: jsonError("طلب غير صالح.", 400) };
    }
    if (typeof body !== "object" || body === null) {
        return { ok: false, response: jsonError("طلب غير صالح.", 400) };
    }
    return { ok: true, port, body: body as Record<string, unknown> };
}

function failure(error: unknown): Response {
    if (error instanceof AdminDbError) {
        return jsonError(error.message, error.status);
    }
    // Never echo the raw error: it can carry connection details.
    console.error("admin entities write failed");
    return jsonError(
        "تعذّر تنفيذ العملية في قاعدة البيانات. لم يُحفظ أي تعديل — حاول مرة أخرى.",
        502,
    );
}

export async function PUT(request: Request) {
    const gated = await gate(request);
    if (!gated.ok) return gated.response;
    const { collection, entity, label } = gated.body;
    if (!isAdminCollection(collection)) {
        return jsonError("مجموعة بيانات غير معروفة.", 400);
    }
    try {
        const result = await upsertAdminEntity(gated.port, collection, entity, label);
        // The seed cache must never serve pre-write data as live.
        invalidateAdminSeedCache();
        // { expire: 0 }: the next public request must see the edit (or the
        // deletion) immediately — "max" served stale for up to a year
        // while revalidating, which hid new entities and kept deleted
        // ones visible (2026-12-30 test).
        revalidateTag(PUBLIC_DATASET_CACHE_TAG, { expire: 0 });
        return Response.json(
            { ok: true, action: result.action, entity: result.entity },
            { headers: NO_STORE },
        );
    } catch (error) {
        return failure(error);
    }
}

export async function DELETE(request: Request) {
    const gated = await gate(request);
    if (!gated.ok) return gated.response;
    const { collection, id, label } = gated.body;
    if (!isAdminCollection(collection)) {
        return jsonError("مجموعة بيانات غير معروفة.", 400);
    }
    if (typeof id !== "string" || id.trim() === "" || id.length > 200) {
        return jsonError("معرّف العنصر غير صالح.", 400);
    }
    try {
        await deleteAdminEntity(gated.port, collection, id, label);
        // The seed cache must never serve pre-write data as live.
        invalidateAdminSeedCache();
        // { expire: 0 }: the next public request must see the edit (or the
        // deletion) immediately — "max" served stale for up to a year
        // while revalidating, which hid new entities and kept deleted
        // ones visible (2026-12-30 test).
        revalidateTag(PUBLIC_DATASET_CACHE_TAG, { expire: 0 });
        return Response.json({ ok: true }, { headers: NO_STORE });
    } catch (error) {
        return failure(error);
    }
}
