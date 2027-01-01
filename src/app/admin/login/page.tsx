import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import logoImage from "@/assets/brand/logo.png";
import { AdminLoginForm } from "@/components/admin/login-form";
import { LoadingState } from "@/components/ui/states";
import { getAdminAuthConfig, safeAdminNextPath } from "@/lib/admin/auth";
import { adminUsersEnabled, sharedPasswordDisabled } from "@/lib/admin/users";

// Admin login. The config check and the `next` search param are request
// data, so they render behind Suspense (cacheComponents) — the locked /
// unlocked state always reflects the server's current environment, never
// a build-time snapshot. Already-signed-in visitors are redirected to
// the dashboard by src/proxy.ts before this page renders.

export const metadata: Metadata = {
    title: "تسجيل الدخول",
    robots: { index: false, follow: false },
};

async function LoginCard({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
    const params = await searchParams;
    const next = safeAdminNextPath(typeof params.next === "string" ? params.next : null);
    const config = getAdminAuthConfig();

    return (
        <div className="w-full max-w-md rounded-panel border border-white/10 bg-navy-950/70 p-6 shadow-glass sm:p-8">
            <div className="flex flex-col items-center gap-3 text-center">
                <Image
                    src={logoImage}
                    alt=""
                    sizes="160px"
                    className="h-14 w-auto [filter:drop-shadow(0_0_1px_rgba(255,255,255,0.6))]"
                />
                <p
                    dir="ltr"
                    lang="en"
                    className="font-score text-2xl font-bold uppercase tracking-wide"
                >
                    EGY <span className="text-brand">BASKETBALL</span>
                </p>
                <h1 className="font-display text-3xl leading-tight">دخول الإدارة</h1>
                <span aria-hidden="true" className="block h-1 w-20 rounded-full bg-brand" />
            </div>

            <div className="mt-6">
                {config.configured ? (
                    <>
                        <p className="mb-4 text-center text-ink-soft">
                            {adminUsersEnabled()
                                ? "سجّل دخول بحسابك، أو بكلمة السر المشتركة لو لسه مفعّلة."
                                : "الداشبورد محمي بكلمة مرور. أدخلها للمتابعة."}
                        </p>
                        <AdminLoginForm
                            next={next}
                            usersEnabled={adminUsersEnabled()}
                            sharedDisabled={sharedPasswordDisabled()}
                        />
                    </>
                ) : (
                    <div
                        role="alert"
                        className="rounded-card border border-amber/40 bg-amber/10 px-4 py-4"
                    >
                        <p className="font-bold text-amber">الداشبورد مقفول حاليًا</p>
                        <p className="mt-2 text-ink-soft">
                            إعدادات دخول الإدارة غير مكتملة على الخادم، فالدخول متوقف تمامًا لحد ما
                            تتظبط. لازم ضبط متغيرات البيئة دي الأول:
                        </p>
                        <ul
                            dir="ltr"
                            className="mt-3 flex flex-col gap-1 text-left font-mono text-sm text-ink"
                        >
                            {config.missing.map((name) => (
                                <li key={name}>{name}</li>
                            ))}
                        </ul>
                        <p className="mt-3 text-sm text-ink-muted">
                            التفاصيل في ملف docs/ADMIN_SECURITY.md داخل المشروع.
                        </p>
                    </div>
                )}
            </div>

            <div className="mt-6 text-center">
                <Link
                    href="/"
                    className="inline-flex min-h-11 items-center rounded-chip px-3 text-sm font-medium text-ink-muted transition-colors hover:bg-white/10 hover:text-ink"
                >
                    العودة للموقع العام
                </Link>
            </div>
        </div>
    );
}

export default function AdminLoginPage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
    return (
        <main className="mx-auto flex min-h-dvh w-full max-w-6xl items-center justify-center px-4 py-10 sm:px-6">
            <Suspense fallback={<LoadingState label="جارٍ تحميل صفحة الدخول..." />}>
                <LoginCard searchParams={searchParams} />
            </Suspense>
        </main>
    );
}
