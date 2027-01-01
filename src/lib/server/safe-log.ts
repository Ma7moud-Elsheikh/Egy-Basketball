// Safe error logging: name + SQLSTATE code only, never the message.
//
// Drizzle/Postgres error messages routinely embed the failed query and
// its parameters — for registration writes that means a minor's name
// and phone number landing in platform logs. Every server log of a
// caught error must go through here so parameters, connection strings
// and submitted data can never leak into logs.

export function safeErrorInfo(error: unknown): { name: string; code: string } {
    if (error instanceof Error) {
        const code = (error as { code?: unknown }).code;
        return {
            name: error.name || "Error",
            // SQLSTATE / errno style codes only (short, no free text).
            code: typeof code === "string" && /^[A-Za-z0-9_]{1,16}$/.test(code) ? code : "",
        };
    }
    return { name: "UnknownError", code: "" };
}

export function logSafeError(scope: string, error: unknown): void {
    const info = safeErrorInfo(error);
    console.error(scope, info.name, info.code);
}
