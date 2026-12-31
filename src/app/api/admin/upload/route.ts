import { randomUUID } from "node:crypto";

import { authorizeAdminRequest, isSameOriginRequest } from "@/lib/admin/auth";

// Device image upload to cloud file storage on the client's own account.
// Prepared for Vercel Blob: connect a Blob store to the Vercel project
// and BLOB_READ_WRITE_TOKEN appears in the environment (copy it to
// .env.local for local dev). The file goes to Blob, the returned https
// URL is what gets saved in the entity/banner field — Postgres stores
// the link only. Without the token this answers 503 and the dashboard
// falls back to a device-local data URL, saying so honestly.

const NO_STORE = { "Cache-Control": "no-store" } as const;
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
};

export async function POST(request: Request) {
    if (!isSameOriginRequest(request.headers)) {
        return Response.json({ error: "طلب غير مسموح من مصدر مختلف." }, { status: 403, headers: NO_STORE });
    }
    const verdict = authorizeAdminRequest(request.headers.get("cookie"));
    if (!verdict.ok) {
        return Response.json({ error: verdict.error }, { status: verdict.status, headers: NO_STORE });
    }
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) {
        return Response.json(
            {
                configured: false,
                error:
                    "تخزين الملفات السحابي غير مربوط بعد (BLOB_READ_WRITE_TOKEN غير موجود)، فالصورة هتتحفظ على الجهاز ده بس ومش هتتنشر لكل الزوار.",
            },
            { status: 503, headers: NO_STORE },
        );
    }
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
        return Response.json({ error: "لم تصل صورة." }, { status: 400, headers: NO_STORE });
    }
    const extension = ALLOWED[file.type];
    if (!extension) {
        return Response.json({ error: "نوع الصورة غير مدعوم. اختر PNG أو JPG أو WebP أو GIF." }, { status: 400, headers: NO_STORE });
    }
    if (file.size > MAX_BYTES) {
        return Response.json({ error: "الصورة أكبر من 5 ميجا. اختر صورة أصغر." }, { status: 413, headers: NO_STORE });
    }
    const pathname = `uploads/${new Date().toISOString().slice(0, 10)}/${randomUUID()}.${extension}`;
    try {
        const response = await fetch(`https://blob.vercel-storage.com/${pathname}`, {
            method: "PUT",
            headers: {
                authorization: `Bearer ${token}`,
                "x-api-version": "7",
                "x-content-type": file.type,
                "x-add-random-suffix": "0",
            },
            body: await file.arrayBuffer(),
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
        return Response.json({ ok: true, url }, { headers: NO_STORE });
    } catch {
        return Response.json(
            { error: "تعذّر الاتصال بتخزين الملفات. لم يُحفظ شيء — حاول مرة أخرى." },
            { status: 502, headers: NO_STORE },
        );
    }
}
