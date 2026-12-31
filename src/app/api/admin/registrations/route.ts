import { and, desc, eq, isNull } from "drizzle-orm";
import { revalidateTag } from "next/cache";

import { OPPORTUNITIES_CACHE_TAG } from "@/lib/server/opportunities";

import { getDb, hasDatabaseUrl } from "@/db";
import {
    academyRequests,
    generalRegistrations,
    opportunityPosts,
    playRegistrations,
} from "@/db/schema";
import { authorizeAdminRequest, isSameOriginRequest } from "@/lib/admin/auth";
import { canPublishPlay } from "@/lib/admin/registrations";
import {
    academyRowColumns,
    generalRowColumns,
    mapAcademyRow,
    mapGeneralRow,
    mapOpportunityRow,
    mapPlayRow,
    opportunityRowColumns,
    playRowColumns,
    parseRegistrationDelete,
    parseRegistrationPatch,
    type RegistrationCollection,
} from "@/lib/server/registrations";

// Dashboard registrations API (behind the admin gate: proxy + this
// re-check, same pattern as /api/admin/seed).
//
//   GET    -> { configured, source, academy, opportunities, play, general }
//             configured:false (no DATABASE_URL) is a normal 200 answer:
//             the dashboard then shows its explicit local fallback.
//   PATCH  -> allowlisted status/level/note/published changes only.
//   DELETE -> soft delete (deleted_at), never a hard row removal.
//
// Contact details leave the server only through this authenticated
// endpoint. Nothing here publishes anything to the public site:
// approving an opportunity or marking a play registration published
// records the review decision; the public pages do not read these
// tables yet (see docs/DATABASE_SETUP.md).

/** Latest rows per collection returned to the dashboard. */
const PAGE_LIMIT = 500;

function json(body: unknown, status = 200) {
    return Response.json(body, {
        status,
        headers: { "Cache-Control": "no-store" },
    });
}

function authorize(request: Request) {
    return authorizeAdminRequest(request.headers.get("cookie"));
}

function databaseError(error: unknown) {
    // Never log registration data — only that the query failed.
    console.error(
        "Admin registrations query failed:",
        error instanceof Error ? error.message : "unknown error",
    );
    return json(
        {
            configured: true,
            error: "تعذّر الاتصال بقاعدة البيانات. المعروض دلوقتي بيانات محلية على الجهاز ده بس.",
            code: "database_unavailable",
        },
        502,
    );
}

export async function GET(request: Request) {
    const verdict = authorize(request);
    if (!verdict.ok) return json({ error: verdict.error }, verdict.status);

    if (!hasDatabaseUrl()) {
        return json({ configured: false, source: "local" });
    }

    try {
        const db = getDb();
        const [academy, opportunities, play, general] = await Promise.all([
            db
                .select(academyRowColumns)
                .from(academyRequests)
                .where(isNull(academyRequests.deletedAt))
                .orderBy(desc(academyRequests.createdAt))
                .limit(PAGE_LIMIT),
            db
                .select(opportunityRowColumns)
                .from(opportunityPosts)
                .where(isNull(opportunityPosts.deletedAt))
                .orderBy(desc(opportunityPosts.createdAt))
                .limit(PAGE_LIMIT),
            db
                .select(playRowColumns)
                .from(playRegistrations)
                .where(isNull(playRegistrations.deletedAt))
                .orderBy(desc(playRegistrations.createdAt))
                .limit(PAGE_LIMIT),
            db
                .select(generalRowColumns)
                .from(generalRegistrations)
                .where(isNull(generalRegistrations.deletedAt))
                .orderBy(desc(generalRegistrations.createdAt))
                .limit(PAGE_LIMIT),
        ]);
        return json({
            configured: true,
            source: "database",
            academy: academy.map(mapAcademyRow),
            opportunities: opportunities.map(mapOpportunityRow),
            play: play.map(mapPlayRow),
            general: general.map(mapGeneralRow),
        });
    } catch (error) {
        return databaseError(error);
    }
}

async function readJsonBody(request: Request): Promise<unknown> {
    try {
        return await request.json();
    } catch {
        return null;
    }
}

export async function PATCH(request: Request) {
    const verdict = authorize(request);
    if (!verdict.ok) return json({ error: verdict.error }, verdict.status);
    if (!isSameOriginRequest(request.headers)) {
        return json({ error: "طلب غير مسموح من مصدر مختلف." }, 403);
    }
    if (!hasDatabaseUrl()) {
        return json(
            {
                configured: false,
                error: "قاعدة البيانات غير مربوطة.",
                code: "database_not_configured",
            },
            503,
        );
    }

    const parsed = parseRegistrationPatch(await readJsonBody(request));
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const { id, patch } = parsed;
    const now = new Date();

    try {
        const db = getDb();
        let updated: { id: string }[] = [];
        switch (patch.collection) {
            case "academy":
                updated = await db
                    .update(academyRequests)
                    .set({ ...patch.set, reviewedAt: now, updatedAt: now })
                    .where(and(eq(academyRequests.id, id), isNull(academyRequests.deletedAt)))
                    .returning({ id: academyRequests.id });
                break;
            case "opportunities":
                updated = await db
                    .update(opportunityPosts)
                    .set({ ...patch.set, reviewedAt: now, updatedAt: now })
                    .where(and(eq(opportunityPosts.id, id), isNull(opportunityPosts.deletedAt)))
                    .returning({ id: opportunityPosts.id });
                break;
            case "general":
                updated = await db
                    .update(generalRegistrations)
                    .set({ ...patch.set, updatedAt: now })
                    .where(
                        and(
                            eq(generalRegistrations.id, id),
                            isNull(generalRegistrations.deletedAt),
                        ),
                    )
                    .returning({ id: generalRegistrations.id });
                break;
            case "play": {
                if (patch.set.published === true) {
                    const [current] = await db
                        .select({
                            ageCategory: playRegistrations.ageCategory,
                            guardianConsent: playRegistrations.guardianConsent,
                        })
                        .from(playRegistrations)
                        .where(
                            and(eq(playRegistrations.id, id), isNull(playRegistrations.deletedAt)),
                        )
                        .limit(1);
                    if (!current) {
                        return json({ error: "التسجيل غير موجود." }, 404);
                    }
                    if (!canPublishPlay(current)) {
                        return json(
                            {
                                error: "ده تسجيل قاصر وموافقة ولي الأمر غير مسجلة، فمش ممكن نشره.",
                            },
                            422,
                        );
                    }
                }
                updated = await db
                    .update(playRegistrations)
                    .set({ ...patch.set, reviewedAt: now, updatedAt: now })
                    .where(and(eq(playRegistrations.id, id), isNull(playRegistrations.deletedAt)))
                    .returning({ id: playRegistrations.id });
                break;
            }
        }
        if (updated.length === 0) {
            return json({ error: "التسجيل غير موجود." }, 404);
        }
        if (patch.collection === "opportunities") {
            // Approval must publish immediately, not after the hourly cache.
            revalidateTag(OPPORTUNITIES_CACHE_TAG, { expire: 0 });
        }
        return json({ ok: true });
    } catch (error) {
        return databaseError(error);
    }
}

export async function DELETE(request: Request) {
    const verdict = authorize(request);
    if (!verdict.ok) return json({ error: verdict.error }, verdict.status);
    if (!isSameOriginRequest(request.headers)) {
        return json({ error: "طلب غير مسموح من مصدر مختلف." }, 403);
    }
    if (!hasDatabaseUrl()) {
        return json(
            {
                configured: false,
                error: "قاعدة البيانات غير مربوطة.",
                code: "database_not_configured",
            },
            503,
        );
    }

    const parsed = parseRegistrationDelete(await readJsonBody(request));
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const { collection, id } = parsed;
    const now = new Date();
    const tables = {
        academy: academyRequests,
        opportunities: opportunityPosts,
        play: playRegistrations,
        general: generalRegistrations,
    } as const;
    const table = tables[collection as RegistrationCollection];

    try {
        const db = getDb();
        // Soft delete only: the row stays for audit/recovery, hidden from
        // every dashboard read (deleted_at IS NULL filter above).
        const updated = await db
            .update(table)
            .set({ deletedAt: now, updatedAt: now })
            .where(and(eq(table.id, id), isNull(table.deletedAt)))
            .returning({ id: table.id });
        if (updated.length === 0) {
            return json({ error: "التسجيل غير موجود." }, 404);
        }
        if (collection === "opportunities") {
            revalidateTag(OPPORTUNITIES_CACHE_TAG, { expire: 0 });
        }
        return json({ ok: true });
    } catch (error) {
        return databaseError(error);
    }
}
