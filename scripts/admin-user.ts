// Manage named admin accounts (Stage 4). Run by Mahmoud/the owner from
// their own machine against their own database — the agent never
// invents accounts or passwords. See docs/ADMIN_USERS.md.
//
//   npm run admin:user -- list
//   npm run admin:user -- create --email a@b.com --name "الاسم" --role owner
//   npm run admin:user -- reset-password --email a@b.com
//   npm run admin:user -- deactivate --email a@b.com
//   npm run admin:user -- activate --email a@b.com
//   npm run admin:user -- set-role --email a@b.com --role editor
//
// The password is read from the ADMIN_USER_PASSWORD environment
// variable for create/reset (never a CLI argument, which would land in
// shell history), minimum 12 characters. Only its scrypt hash is
// stored. Deactivation/reset immediately invalidates live sessions
// (token fingerprint + registry checks in authorizeAdminRequestFull).

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";

import { getDb, hasDatabaseUrl } from "../src/db/index";
import { adminUsers } from "../src/db/schema";
import {
    ADMIN_ROLES,
    MIN_USER_PASSWORD_LENGTH,
    hashAdminPassword,
    isPlausibleAdminEmail,
    normalizeAdminEmail,
    type AdminRole,
} from "../src/lib/admin/users";

function arg(name: string): string | undefined {
    const index = process.argv.indexOf(`--${name}`);
    return index >= 0 ? process.argv[index + 1] : undefined;
}

function fail(message: string): never {
    console.error(message);
    process.exit(1);
}

function readPassword(): string {
    const password = process.env.ADMIN_USER_PASSWORD ?? "";
    if (password.length < MIN_USER_PASSWORD_LENGTH) {
        fail(
            `ADMIN_USER_PASSWORD لازم تكون ${MIN_USER_PASSWORD_LENGTH} حرف على الأقل. ` +
                "مثال (PowerShell): $env:ADMIN_USER_PASSWORD='...' ثم شغّل الأمر، وبعدين امسحها: Remove-Item Env:ADMIN_USER_PASSWORD",
        );
    }
    return password;
}

async function main(): Promise<void> {
    if (!hasDatabaseUrl()) {
        fail("DATABASE_URL غير موجود في .env.local — الحسابات بتتخزن في قاعدة البيانات.");
    }
    const command = process.argv[2];
    const db = getDb();
    const email = normalizeAdminEmail(arg("email") ?? "");

    switch (command) {
        case "list": {
            const rows = await db
                .select({
                    email: adminUsers.email,
                    displayName: adminUsers.displayName,
                    role: adminUsers.role,
                    isActive: adminUsers.isActive,
                    lastLoginAt: adminUsers.lastLoginAt,
                })
                .from(adminUsers);
            if (rows.length === 0) {
                console.log("لا توجد حسابات بعد.");
                return;
            }
            for (const row of rows) {
                console.log(
                    `${row.email} — ${row.displayName} — ${row.role} — ${
                        row.isActive ? "مفعّل" : "موقوف"
                    } — آخر دخول: ${row.lastLoginAt?.toISOString() ?? "لم يدخل بعد"}`,
                );
            }
            return;
        }
        case "create": {
            const name = (arg("name") ?? "").trim();
            const role = (arg("role") ?? "editor") as AdminRole;
            if (!isPlausibleAdminEmail(email)) fail("--email غير صالح.");
            if (!name) fail("--name مطلوب (الاسم اللي هيظهر في سجل التدقيق).");
            if (!ADMIN_ROLES.includes(role)) {
                fail(`--role لازم تكون واحدة من: ${ADMIN_ROLES.join(" / ")}`);
            }
            const existing = await db
                .select({ id: adminUsers.id })
                .from(adminUsers)
                .where(eq(adminUsers.email, email))
                .limit(1);
            if (existing.length > 0) fail("فيه حساب بنفس البريد أصلًا.");
            await db.insert(adminUsers).values({
                id: randomUUID(),
                email,
                displayName: name.slice(0, 80),
                passwordHash: hashAdminPassword(readPassword()),
                role,
                isActive: true,
            });
            console.log(`اتعمل حساب ${email} بدور ${role}.`);
            console.log("فعّل الدخول بالحسابات: ADMIN_USERS_ENABLED=1 في بيئة الاستضافة.");
            return;
        }
        case "reset-password": {
            if (!isPlausibleAdminEmail(email)) fail("--email غير صالح.");
            const updated = await db
                .update(adminUsers)
                .set({ passwordHash: hashAdminPassword(readPassword()), updatedAt: new Date() })
                .where(eq(adminUsers.email, email))
                .returning({ id: adminUsers.id });
            if (updated.length === 0) fail("لا يوجد حساب بهذا البريد.");
            console.log("اتغيرت كلمة السر. كل الجلسات الحالية للحساب ده اتلغت تلقائيًا.");
            return;
        }
        case "deactivate":
        case "activate": {
            if (!isPlausibleAdminEmail(email)) fail("--email غير صالح.");
            const updated = await db
                .update(adminUsers)
                .set({ isActive: command === "activate", updatedAt: new Date() })
                .where(eq(adminUsers.email, email))
                .returning({ id: adminUsers.id });
            if (updated.length === 0) fail("لا يوجد حساب بهذا البريد.");
            console.log(
                command === "activate"
                    ? "اتفعّل الحساب."
                    : "اتوقف الحساب وجلساته الحالية اتلغت تلقائيًا.",
            );
            return;
        }
        case "set-role": {
            const role = (arg("role") ?? "") as AdminRole;
            if (!isPlausibleAdminEmail(email)) fail("--email غير صالح.");
            if (!ADMIN_ROLES.includes(role)) {
                fail(`--role لازم تكون واحدة من: ${ADMIN_ROLES.join(" / ")}`);
            }
            const updated = await db
                .update(adminUsers)
                .set({ role, updatedAt: new Date() })
                .where(eq(adminUsers.email, email))
                .returning({ id: adminUsers.id });
            if (updated.length === 0) fail("لا يوجد حساب بهذا البريد.");
            console.log(`الدور بقى ${role} (بيتطبق فورًا على الجلسات الحالية).`);
            return;
        }
        default:
            fail(
                "الأوامر: list | create | reset-password | deactivate | activate | set-role — راجع docs/ADMIN_USERS.md",
            );
    }
}

main().catch((error: unknown) => {
    console.error(
        "admin-user failed:",
        error instanceof Error ? error.name : "UnknownError",
    );
    process.exit(1);
});
