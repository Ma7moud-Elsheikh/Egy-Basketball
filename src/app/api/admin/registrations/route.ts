import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath, revalidateTag } from "next/cache";

import { OPPORTUNITIES_CACHE_TAG } from "@/lib/server/opportunities";

import { getDb, hasDatabaseUrl } from "@/db";
import {
    academyRequests,
    generalRegistrations,
    opportunityPosts,
    playRegistrations,
} from "@/db/schema";
import { isSameOriginRequest } from "@/lib/admin/auth";
import { authorizeAdminRequestFull, writeAuditEntry } from "@/lib/admin/session-store";
import { ADMIN_FORBIDDEN_MESSAGE, roleCanPerform } from "@/lib/admin/users";
import { logSafeError } from "@/lib/server/safe-log";
import { canPublishPlay } from "@/lib/admin/registrations";
import {
    academyRowColumns,
    generalRowColumns,
    mapAcademyRow,
    mapGeneralRow,
    mapOpportunityRow,
    mapPlayRow,
    opportunityRowColumns,
    parseRegistrationDelete,
    parseRegistrationPatch,
    parseRegistrationsPageParams,
    playRowColumns,
    type RegistrationCollection,
} from "@/lib/server/registrations";

// Dashboard registrations API (behind the admin gate: proxy + this
// re-check, same pattern as /api/admin/seed).
//
//   GET    ?page=&pageSize=&collection=
//          -> { configured, source, academy, opportunities, play,
//               general, pagination } with REAL pagination and totals
//             (the old silent 500-row cap hid everything past it).
//             With ?collection= only that collection's page is
//             returned (load-more). configured:false (no DATABASE_URL)
//             is a normal 200 answer: the dashboard then shows its
//             explicit local fallback.
//   PATCH  -> allowlisted status/level/note/published/ageYears changes,
//             optimistic-locked by expectedVersion (409 on stale tab).
//   DELETE -> soft delete by default; { purge: true } is the hard
//             erasure for a deletion request, audited. Retention
//             purge of old rows: scripts/db-purge-registrations.ts.
//
// Contact details leave the server only through this authenticated
// endpoint.

function json(body: unknown, status = 200) {
    return Response.json(body, {
        status,
        headers: { "Cache-Control": "no-store" },
    });
}

function authorize(request: Request) {
    return authorizeAdminRequestFull(request.headers.get("cookie"));
}

function databaseError(error: unknown) {
    // Name/code only: Drizzle messages embed query parameters, which
    // for registrations are names and phone numbers of (often) minors.
    logSafeError("Admin registrations query failed", error);
    return json(
        {
            configured: true,
            error: "تعذّر الاتصال بقاعدة البيانات. المعروض دلوقتي بيانات محلية على الجهاز ده بس.",
            code: "database_unavailable",
        },
        502,
    );
}

const TABLES = {
    academy: academyRequests,
    opportunities: opportunityPosts,
    play: playRegistrations,
    general: generalRegistrations,
} as const;

type PageMeta = { page: number; pageSize: number; total: number; totalPages: number };

function pageMeta(page: number, pageSize: number, total: number): PageMeta {
    return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function GET(request: Request) {
    const verdict = await authorize(request);
    if (!verdict.ok) return json({ error: verdict.error }, verdict.status);

    if (!hasDatabaseUrl()) {
        return json({ configured: false, source: "local" });
    }

    const { page, pageSize, collection } = parseRegistrationsPageParams(
        new URL(request.url).searchParams,
    );
    const offset = (page - 1) * pageSize;

    try {
        const db = getDb();
        const wanted: RegistrationCollection[] = collection
            ? [collection]
            : ["academy", "opportunities", "play", "general"];

        const fetchPage = async (name: RegistrationCollection) => {
            const table = TABLES[name];
            const columns =
                name === "academy"
                    ? academyRowColumns
                    : name === "opportunities"
                      ? opportunityRowColumns
                      : name === "play"
                        ? playRowColumns
                        : generalRowColumns;
            const [rows, totals] = await Promise.all([
                db
                    .select(columns)
                    .from(table)
                    .where(isNull(table.deletedAt))
                    .orderBy(desc(table.createdAt), desc(table.id))
                    .limit(pageSize)
                    .offset(offset),
                db.select({ value: count() }).from(table).where(isNull(table.deletedAt)),
            ]);
            const mapped =
                name === "academy"
                    ? (rows as Parameters<typeof mapAcademyRow>[0][]).map(mapAcademyRow)
                    : name === "opportunities"
                      ? (rows as Parameters<typeof mapOpportunityRow>[0][]).map(mapOpportunityRow)
                      : name === "play"
                        ? (rows as Parameters<typeof mapPlayRow>[0][]).map(mapPlayRow)
                        : (rows as Parameters<typeof mapGeneralRow>[0][]).map(mapGeneralRow);
            return { rows: mapped, meta: pageMeta(page, pageSize, Number(totals[0]?.value ?? 0)) };
        };

        const results = await Promise.all(wanted.map(fetchPage));
        const body: Record<string, unknown> = {
            configured: true,
            source: "database",
            pagination: {} as Record<string, PageMeta>,
        };
        wanted.forEach((name, index) => {
            body[name] = results[index].rows;
            (body.pagination as Record<string, PageMeta>)[name] = results[index].meta;
        });
        return json(body);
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

const STALE_MESSAGE =
    "التسجيل ده اتعدّل أو اتحذف من تبويب أو جهاز تاني بعد ما فتحته، فالتعديل اترفض عشان ما يضيعش الأحدث. حدّث الصفحة وحاول تاني.";

export async function PATCH(request: Request) {
    const verdict = await authorize(request);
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
    const { id, patch, expectedVersion } = parsed;
    const now = new Date();
    const table = TABLES[patch.collection];
    const liveAtVersion = and(
        eq(table.id, id),
        isNull(table.deletedAt),
        eq(table.version, expectedVersion),
    );

    try {
        const db = getDb();
        if (patch.collection === "play" && patch.set.published === true) {
            const [current] = await db
                .select({
                    ageCategory: playRegistrations.ageCategory,
                    ageYears: playRegistrations.ageYears,
                    guardianConsent: playRegistrations.guardianConsent,
                })
                .from(playRegistrations)
                .where(and(eq(playRegistrations.id, id), isNull(playRegistrations.deletedAt)))
                .limit(1);
            if (!current) {
                return json({ error: "التسجيل غير موجود." }, 404);
            }
            // A structured age in the same patch counts: the reviewer
            // recording the exact age and publishing in one action is
            // judged by the age they just recorded.
            const effective = {
                ...current,
                ageYears: patch.set.ageYears !== undefined ? patch.set.ageYears : current.ageYears,
            };
            if (!canPublishPlay(effective)) {
                return json(
                    {
                        error: "ده تسجيل قاصر (أو عمره غير مؤكد) وموافقة ولي الأمر غير مسجلة، فمش ممكن نشره. سجّل السن الدقيق أو موافقة ولي الأمر الأول.",
                    },
                    422,
                );
            }
        }

        const set = {
            ...patch.set,
            updatedAt: now,
            version: sql`${table.version} + 1`,
            ...(patch.collection !== "general" ? { reviewedAt: now } : {}),
        };
        const updated = await db
            .update(table)
            .set(set)
            .where(liveAtVersion)
            .returning({ id: table.id, version: table.version });
        if (updated.length === 0) {
            const [existing] = await db
                .select({ id: table.id })
                .from(table)
                .where(and(eq(table.id, id), isNull(table.deletedAt)))
                .limit(1);
            return existing
                ? json({ error: STALE_MESSAGE, code: "stale_version" }, 409)
                : json({ error: "التسجيل غير موجود." }, 404);
        }
        await writeAuditEntry({
            actor: verdict.actor,
            actorId: verdict.uid,
            action: "update",
            collection: `registrations:${patch.collection}`,
            entityId: id,
            label: "مراجعة تسجيل من الداش بورد",
        });
        if (patch.collection === "opportunities") {
            // Approval must publish immediately, not after the hourly cache.
            revalidateTag(OPPORTUNITIES_CACHE_TAG, { expire: 0 });
            revalidatePath("/opportunities");
        }
        return json({ ok: true, version: updated[0].version });
    } catch (error) {
        return databaseError(error);
    }
}

export async function DELETE(request: Request) {
    const verdict = await authorize(request);
    if (!verdict.ok) return json({ error: verdict.error }, verdict.status);
    // Owner-only (Stage 4 roles; proxy enforces centrally too).
    if (!roleCanPerform(verdict.role, "DELETE", "/api/admin/registrations")) {
        return json({ error: ADMIN_FORBIDDEN_MESSAGE }, 403);
    }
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
    const { collection, id, expectedVersion, purge } = parsed;
    const now = new Date();
    const table = TABLES[collection];

    try {
        const db = getDb();
        if (purge) {
            // Hard erasure for a deletion request: the row itself is
            // removed (not just hidden), still version-locked so a
            // stale tab cannot erase a record someone else just
            // reviewed, and audited without personal data.
            const removed = await db
                .delete(table)
                .where(and(eq(table.id, id), eq(table.version, expectedVersion)))
                .returning({ id: table.id });
            if (removed.length === 0) {
                const [existing] = await db
                    .select({ id: table.id })
                    .from(table)
                    .where(eq(table.id, id))
                    .limit(1);
                return existing
                    ? json({ error: STALE_MESSAGE, code: "stale_version" }, 409)
                    : json({ error: "التسجيل غير موجود." }, 404);
            }
            await writeAuditEntry({
                actor: verdict.actor,
                actorId: verdict.uid,
                action: "delete",
                collection: `registrations:${collection}`,
                entityId: id,
                label: "محو نهائي لتسجيل من الداش بورد (طلب حذف)",
            });
        } else {
            // Soft delete: hidden from every dashboard read, hard-purged
            // later by the retention policy (docs/DATA_RETENTION.md).
            const updated = await db
                .update(table)
                .set({ deletedAt: now, updatedAt: now, version: sql`${table.version} + 1` })
                .where(
                    and(
                        eq(table.id, id),
                        isNull(table.deletedAt),
                        eq(table.version, expectedVersion),
                    ),
                )
                .returning({ id: table.id });
            if (updated.length === 0) {
                const [existing] = await db
                    .select({ id: table.id })
                    .from(table)
                    .where(and(eq(table.id, id), isNull(table.deletedAt)))
                    .limit(1);
                return existing
                    ? json({ error: STALE_MESSAGE, code: "stale_version" }, 409)
                    : json({ error: "التسجيل غير موجود." }, 404);
            }
            await writeAuditEntry({
                actor: verdict.actor,
                actorId: verdict.uid,
                action: "delete",
                collection: `registrations:${collection}`,
                entityId: id,
                label: "حذف تسجيل من الداش بورد (حذف ناعم)",
            });
        }
        if (collection === "opportunities") {
            revalidateTag(OPPORTUNITIES_CACHE_TAG, { expire: 0 });
            revalidatePath("/opportunities");
        }
        return json({ ok: true, purged: purge });
    } catch (error) {
        return databaseError(error);
    }
}
