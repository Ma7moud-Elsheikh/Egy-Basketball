import { randomUUID } from "node:crypto";

import { getDb, hasDatabaseUrl } from "@/db";
import {
    academyRequests,
    generalRegistrations,
    opportunityPosts,
    playRegistrations,
} from "@/db/schema";
import { getClientIp, isSameOriginRequest } from "@/lib/admin/auth";
import { consumeRateLimit } from "@/lib/admin/session-store";
import { logSafeError } from "@/lib/server/safe-log";
import {
    buildRegistrationInsert,
    cairoToday,
    parsePublicSubmission,
} from "@/lib/server/registrations";

// POST /api/registrations { form, values, privacy, guardian, website? }
//
// Public registration intake (academy / return-to-basket / directory /
// venue / opportunity). Protection: same-origin check, JSON-only with a
// body-size cap, honeypot, per-IP rate limit, and full server-side
// re-validation (parsePublicSubmission) — the browser checks are UX,
// not security. Contact details and minors' data go only into the
// registration tables and are never echoed back or published.
//
// When DATABASE_URL is not configured this answers 503 with
// code "database_not_configured" and the form tells the visitor
// plainly that nothing was saved or received (no device-local copy of
// registration data is kept). It never pretends a submission was
// received when it was not stored.

const MAX_BODY_BYTES = 16 * 1024;

// Submission counter per IP (fixed window), counted atomically in
// Postgres when a database is configured (shared across serverless
// instances); in-memory only in the no-database mode.
const SUBMISSION_SCOPE = "public-registrations";
const SUBMISSION_MAX = 20;
const SUBMISSION_WINDOW_MS = 60 * 60 * 1000;

function json(body: unknown, status: number, extraHeaders?: HeadersInit) {
    return Response.json(body, {
        status,
        headers: { "Cache-Control": "no-store", ...extraHeaders },
    });
}

export async function POST(request: Request) {
    if (!isSameOriginRequest(request.headers)) {
        return json({ error: "طلب غير مسموح من مصدر مختلف." }, 403);
    }
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
        return json({ error: "طلب غير صالح." }, 415);
    }

    const ip = getClientIp(request.headers);
    // Count every attempt atomically, valid or not, so invalid spam is
    // limited too and concurrent instances share one counter.
    const limit = await consumeRateLimit(SUBMISSION_SCOPE, ip, {
        maxAttempts: SUBMISSION_MAX,
        windowMs: SUBMISSION_WINDOW_MS,
    });
    if (limit === "unavailable") {
        return json(
            {
                error: "تعذّر حفظ الطلب حاليًا. حاول مرة أخرى بعد شوية.",
                code: "database_unavailable",
            },
            503,
        );
    }
    if (!limit.allowed) {
        return json({ error: "محاولات إرسال كتيرة. استنى شوية وحاول مرة أخرى." }, 429, {
            "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)),
        });
    }

    let text: string;
    try {
        text = await request.text();
    } catch {
        return json({ error: "طلب غير صالح." }, 400);
    }
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
        return json({ error: "الطلب كبير جدًا." }, 413);
    }
    let body: unknown;
    try {
        body = JSON.parse(text);
    } catch {
        return json({ error: "طلب غير صالح." }, 400);
    }

    const parsed = parsePublicSubmission(body);
    if (!parsed.ok) {
        return json({ error: "راجع البيانات وحاول مرة أخرى.", errors: parsed.errors }, 400);
    }

    if (!hasDatabaseUrl()) {
        return json(
            {
                error: "قاعدة البيانات غير مربوطة حاليًا.",
                code: "database_not_configured",
            },
            503,
        );
    }

    const id = `${parsed.form}-${randomUUID()}`;
    const insert = buildRegistrationInsert(
        parsed.form,
        parsed.values,
        parsed.guardian,
        id,
        cairoToday(),
    );

    try {
        const db = getDb();
        switch (insert.table) {
            case "academy":
                await db.insert(academyRequests).values(insert.row);
                break;
            case "opportunities":
                await db.insert(opportunityPosts).values(insert.row);
                break;
            case "play":
                await db.insert(playRegistrations).values(insert.row);
                break;
            case "general":
                await db.insert(generalRegistrations).values(insert.row);
                break;
        }
    } catch (error) {
        // Name/code only: the raw message embeds the insert parameters
        // (name / phone of the registrant, often a minor).
        logSafeError("Registration insert failed", error);
        return json(
            {
                error: "تعذّر حفظ الطلب في قاعدة البيانات حاليًا.",
                code: "database_unavailable",
            },
            502,
        );
    }

    return json({ ok: true, stored: "database", reference: id }, 201);
}
