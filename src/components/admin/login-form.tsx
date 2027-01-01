"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { inputClasses } from "./ui";

// Admin login form: posts the password to /api/admin/login, which sets
// the httpOnly session cookie. On success a full navigation loads the
// dashboard fresh (proxy + data provider see the new cookie).

export function AdminLoginForm({
    next,
    usersEnabled = false,
    sharedDisabled = false,
}: {
    next: string;
    /** Named accounts enabled on the server (Stage 4). */
    usersEnabled?: boolean;
    sharedDisabled?: boolean;
}) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [remember, setRemember] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    async function onSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (submitting) return;
        setSubmitting(true);
        setError(null);
        try {
            const response = await fetch("/api/admin/login", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                    password,
                    ...(usersEnabled && email.trim() ? { email: email.trim() } : {}),
                    next,
                    remember,
                }),
            });
            const payload: unknown = await response.json().catch(() => null);
            const record =
                typeof payload === "object" && payload !== null
                    ? (payload as Record<string, unknown>)
                    : {};
            if (!response.ok) {
                setError(
                    typeof record.error === "string"
                        ? record.error
                        : "تعذّر تسجيل الدخول. حاول مرة أخرى.",
                );
                setSubmitting(false);
                return;
            }
            const target = typeof record.next === "string" ? record.next : "/admin";
            window.location.assign(target);
        } catch {
            setError("تعذّر الاتصال بالخادم. تأكد من الاتصال وحاول مرة أخرى.");
            setSubmitting(false);
        }
    }

    return (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate={false}>
            {usersEnabled ? (
                <div className="flex flex-col gap-2">
                    <label htmlFor="admin-email" className="font-bold text-ink">
                        البريد الإلكتروني{sharedDisabled ? "" : " (للحسابات المسماة)"}
                    </label>
                    <input
                        id="admin-email"
                        name="email"
                        type="email"
                        dir="ltr"
                        autoComplete="username"
                        required={sharedDisabled}
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        className={`${inputClasses} text-start`}
                        placeholder={
                            sharedDisabled
                                ? "name@example.com"
                                : "سيبه فاضي للدخول بكلمة السر المشتركة"
                        }
                    />
                </div>
            ) : null}
            <div className="flex flex-col gap-2">
                <label htmlFor="admin-password" className="font-bold text-ink">
                    كلمة مرور الإدارة
                </label>
                <div className="relative">
                    <input
                        id="admin-password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        autoFocus
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        className={`${inputClasses} pe-20`}
                        aria-describedby={error ? "admin-login-error" : undefined}
                    />
                    <button
                        type="button"
                        onClick={() => setShowPassword((show) => !show)}
                        aria-pressed={showPassword}
                        className="absolute inset-y-0 end-1 min-h-11 rounded-chip px-3 text-sm font-medium text-ink-muted transition-colors hover:bg-white/10 hover:text-ink"
                    >
                        {showPassword ? "إخفاء" : "إظهار"}
                    </button>
                </div>
            </div>

            <label className="flex cursor-pointer items-start gap-3 text-sm text-ink-muted">
                <input
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                    className="mt-1 size-5 accent-brand"
                />
                <span>
                    <span className="font-bold text-ink">حفظ تسجيل هذا الجهاز</span>
                    <span className="block">
                        لن نطلب كلمة السر على هذا الجهاز إلا بعد 3 أيام من عدم فتح
                        الداشبورد، وكل فتح يجدد المدة.
                    </span>
                </span>
            </label>

            {error ? (
                <p
                    id="admin-login-error"
                    role="alert"
                    className="rounded-card border border-status-live/50 bg-status-live-surface px-4 py-3 font-medium text-status-live"
                >
                    {error}
                </p>
            ) : null}

            <Button type="submit" size="lg" disabled={submitting || password.length === 0}>
                {submitting ? "جارٍ التحقق..." : "دخول الداشبورد"}
            </Button>
        </form>
    );
}
