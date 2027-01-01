import { revalidatePath, revalidateTag } from "next/cache";

import { isSameOriginRequest } from "@/lib/admin/auth";
import { authorizeAdminRequestFull } from "@/lib/admin/session-store";
import { logSafeError } from "@/lib/server/safe-log";
import { invalidatePublicForEntity } from "@/lib/data/cache-tags";
import {
    AdminDbError,
    applyAdminWriteToSeedCache,
    deleteAdminEntity,
    getAdminDbPort,
    upsertAdminEntity,
    type AdminDbPort,
    type ClubSelectionGuard,
} from "@/lib/admin/db-repository";
import { isAdminCollection } from "@/lib/admin/entity-schemas";

// Dashboard writes to Neon Postgres (Stage 2).
//
//   PUT    /api/admin/entities { collection, entity, label, expectedVersion }
//   DELETE /api/admin/entities { collection, id, label, expectedVersion }
//
// expectedVersion is the optimistic-lock token the dashboard read
// (null for a create). It is REQUIRED: a request without it is a
// stale/foreign client and is refused rather than allowed to
// overwrite or resurrect rows silently (Stage 3, 2026-12-31).
//
// Protected like the seed route: proxy session check + authorizeAdminRequest
// re-check here, plus the same-origin check used by login/logout (CSRF
// belt-and-braces on top of SameSite=Lax). Without DATABASE_URL these
// answer 503 — writes NEVER silently fall back to server-side local
// storage; the UI keeps its explicit local-overlay mode instead.

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** Generous cap for entity payloads; image fields are URLs, never data URLs. */
const MAX_BODY_BYTES = 4_000_000;

function jsonError(error: string, status: number) {
    return Response.json({ error }, { status, headers: NO_STORE });
}

type Gate =
    | {
          ok: true;
          port: AdminDbPort;
          body: Record<string, unknown>;
          actor: string;
          uid: string | null;
      }
    | { ok: false; response: Response };

async function gate(request: Request): Promise<Gate> {
    if (!isSameOriginRequest(request.headers)) {
        return { ok: false, response: jsonError("طلب غير مسموح من مصدر مختلف.", 403) };
    }
    const verdict = await authorizeAdminRequestFull(request.headers.get("cookie"));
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
    return {
        ok: true,
        port,
        body: body as Record<string, unknown>,
        actor: verdict.actor,
        uid: verdict.uid,
    };
}

function parseExpectedVersion(
    body: Record<string, unknown>,
): { ok: true; value: number | null } | { ok: false; response: Response } {
    const value = body.expectedVersion;
    if (value === null) return { ok: true, value: null };
    if (typeof value === "number" && Number.isInteger(value) && value >= 1) {
        return { ok: true, value };
    }
    return {
        ok: false,
        response: jsonError(
            "طلب الحفظ ناقص رقم نسخة العنصر، فاترفض حمايةً من الكتابة فوق تعديل أحدث. حدّث الصفحة وحاول تاني.",
            400,
        ),
    };
}

function failure(error: unknown): Response {
    if (error instanceof AdminDbError) {
        // Structured code/field (e.g. slug_taken -> slug) so the form
        // can pin the message on the exact field, not just toast it.
        return Response.json(
            {
                error: error.message,
                ...(error.code ? { code: error.code } : {}),
                ...(error.field ? { field: error.field } : {}),
            },
            { status: error.status, headers: NO_STORE },
        );
    }
    // Never echo the raw error: it can carry connection details.
    logSafeError("admin entities write failed", error);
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
    const expected = parseExpectedVersion(gated.body);
    if (!expected.ok) return expected.response;
    // Team club-picker resolution (see ClubSelectionGuard): parsed
    // defensively; a missing/malformed guard stays undefined and the
    // repository refuses the team save rather than guessing intent.
    const rawGuard = (gated.body.selectionGuards as Record<string, unknown> | undefined)
        ?.clubId as Record<string, unknown> | undefined;
    const clubSelection: ClubSelectionGuard | undefined =
        rawGuard &&
        (rawGuard.state === "selected" ||
            rawGuard.state === "explicit-none" ||
            rawGuard.state === "pending" ||
            rawGuard.state === "undecided")
            ? {
                  state: rawGuard.state,
                  typedText:
                      typeof rawGuard.typedText === "string"
                          ? rawGuard.typedText.slice(0, 200)
                          : undefined,
              }
            : undefined;
    try {
        const result = await upsertAdminEntity(
            gated.port,
            collection,
            entity,
            label,
            new Date(),
            gated.actor,
            {
                expectedVersion: expected.value,
                enforceVersion: true,
                actorId: gated.uid,
                clubSelection,
            },
        );
        // Patch the seed cache with the stored entity: the next
        // dashboard open serves it without re-pulling ~6 MB from Neon.
        applyAdminWriteToSeedCache({
            collection,
            action: result.action,
            entity: result.entity,
            entityId: result.entity.id,
            label: typeof label === "string" ? label : result.entity.id,
            actor: gated.actor,
            auditId: result.auditId,
        });
        // Expire the saved kind's cache tag immediately
        // ({ expire: 0 } — see cache-tags.ts) AND the entity's public
        // paths, so a cached 404 for its direct page (rendered during
        // a degraded-data window) cannot outlive the save.
        invalidatePublicForEntity(collection, result.entity, revalidateTag, revalidatePath);
        return Response.json(
            { ok: true, action: result.action, entity: result.entity, auditId: result.auditId },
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
    const expected = parseExpectedVersion(gated.body);
    if (!expected.ok) return expected.response;
    if (expected.value === null) {
        return jsonError("طلب الحذف ناقص رقم نسخة العنصر. حدّث الصفحة وحاول تاني.", 400);
    }
    try {
        const deleted = await deleteAdminEntity(
            gated.port,
            collection,
            id,
            label,
            new Date(),
            gated.actor,
            {
                expectedVersion: expected.value,
                enforceVersion: true,
                actorId: gated.uid,
            },
        );
        applyAdminWriteToSeedCache({
            collection,
            action: "delete",
            entity: null,
            entityId: id,
            label: typeof label === "string" ? label : id,
            actor: gated.actor,
            auditId: deleted.auditId,
        });
        // Tag + public paths, as on save: the deleted entity's
        // section/home/search entries must not keep serving it.
        invalidatePublicForEntity(collection, { id }, revalidateTag, revalidatePath);
        return Response.json({ ok: true }, { headers: NO_STORE });
    } catch (error) {
        return failure(error);
    }
}
