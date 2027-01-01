import { randomUUID } from "node:crypto";

import { getDb, hasDatabaseUrl } from "@/db";
import { mediaAssets } from "@/db/schema";
import { isSameOriginRequest } from "@/lib/admin/auth";
import { authorizeAdminRequestFull, writeAuditEntry } from "@/lib/admin/session-store";
import { IMAGE_CONTENT_TYPES, IMAGE_EXTENSIONS, inspectImage } from "@/lib/server/image-inspect";
import { logSafeError } from "@/lib/server/safe-log";

// Device image upload to cloud file storage on the client's own account.
// Prepared for Vercel Blob: connect a Blob store to the Vercel project
// and BLOB_READ_WRITE_TOKEN appears in the environment (copy it to
// .env.local for local dev). The file goes to Blob, the returned https
// URL is what gets saved in the entity/banner field — Postgres stores
// the link only. Without the token this answers 503 and NOTHING is
// saved: there is no data-URL fallback (that used to write the image
// itself into Postgres and publish it while claiming device-only).
//
// Stage 3 (2026-12-31): the bytes are inspected, not the client's word
// for them — magic-byte sniffing, declared-type match, dimension cap,
// and EXIF/GPS/metadata stripping before anything is stored. Every
// upload is registered in media_assets so orphaned files (replaced or
// deleted references) can be found and cleaned by
// scripts/cleanup-orphan-uploads.ts instead of staying public forever.

const NO_STORE = { "Cache-Control": "no-store" } as const;
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
    if (!isSameOriginRequest(request.headers)) {
        return Response.json(
            { error: "طلب غير مسموح من مصدر مختلف." },
            { status: 403, headers: NO_STORE },
        );
    }
    const verdict = await authorizeAdminRequestFull(request.headers.get("cookie"));
    if (!verdict.ok) {
        return Response.json(
            { error: verdict.error },
            { status: verdict.status, headers: NO_STORE },
        );
    }
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) {
        return Response.json(
            {
                configured: false,
                error: "تخزين الملفات السحابي غير مربوط بعد (BLOB_READ_WRITE_TOKEN غير موجود)، فالصورة لم تُحفظ أصلًا. اربط تخزين الملفات على حساب العميل أو الصق رابط صورة https جاهز.",
            },
            { status: 503, headers: NO_STORE },
        );
    }
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
        return Response.json({ error: "لم تصل صورة." }, { status: 400, headers: NO_STORE });
    }
    if (file.size > MAX_BYTES) {
        return Response.json(
            { error: "الصورة أكبر من 5 ميجا. اختر صورة أصغر." },
            { status: 413, headers: NO_STORE },
        );
    }
    const raw = new Uint8Array(await file.arrayBuffer());
    const inspected = inspectImage(raw, file.type);
    if (!inspected.ok) {
        return Response.json({ error: inspected.error }, { status: 400, headers: NO_STORE });
    }
    const { kind, bytes } = inspected.image;
    const pathname = `uploads/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.${IMAGE_EXTENSIONS[kind]}`;
    try {
        const response = await fetch(`https://blob.vercel-storage.com/${pathname}`, {
            method: "PUT",
            headers: {
                authorization: `Bearer ${token}`,
                "x-api-version": "7",
                // The sniffed type, never the client-declared one.
                "x-content-type": IMAGE_CONTENT_TYPES[kind],
                "x-add-random-suffix": "0",
            },
            body: bytes as BodyInit,
        });
        const payload: unknown = await response.json().catch(() => null);
        const url =
            typeof payload === "object" && payload !== null
                ? (payload as { url?: unknown }).url
                : null;
        if (!response.ok || typeof url !== "string") {
            return Response.json(
                { error: "تعذّر رفع الصورة لتخزين الملفات. لم يُحفظ شيء — حاول مرة أخرى." },
                { status: 502, headers: NO_STORE },
            );
        }
        // Registry row for orphan cleanup. Best-effort: a registry
        // failure must not lose an upload the admin just made, but it
        // is logged (name only) so the gap is visible.
        if (hasDatabaseUrl()) {
            try {
                await getDb()
                    .insert(mediaAssets)
                    .values({
                        id: randomUUID(),
                        path: url,
                        kind: "upload",
                        entityType: null,
                        entityId: null,
                    })
                    .onConflictDoNothing();
            } catch (error) {
                logSafeError("media registry insert failed", error);
            }
        }
        await writeAuditEntry({
            actor: verdict.actor,
            actorId: verdict.uid,
            action: "create",
            collection: "mediaUpload",
            entityId: null,
            label: "رفع صورة لتخزين الملفات السحابي (بعد فحص المحتوى وإزالة بيانات EXIF)",
        });
        return Response.json({ ok: true, url }, { headers: NO_STORE });
    } catch {
        return Response.json(
            { error: "تعذّر الاتصال بتخزين الملفات. لم يُحفظ شيء — حاول مرة أخرى." },
            { status: 502, headers: NO_STORE },
        );
    }
}
