"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
    validateSubmission,
    type FormErrors,
    type FormField,
    type FormValues,
    type RegistrationFormDef,
} from "@/lib/forms";
import { routes } from "@/lib/routes";

// Shared registration form for every client service (academy, return to
// basket, directory, venue, opportunity).
//
// A valid submission is POSTed to /api/registrations, which stores it
// in Postgres when DATABASE_URL is configured on the server. When the
// database is not configured (503) or unreachable, the submission falls
// back — explicitly, in the visitor-facing copy — to this browser's
// localStorage only, and the copy says plainly that the team has NOT
// received it yet. It never claims receipt for a device-only save.

const STORAGE_KEY = "egy-basketball-registrations";

const inputClasses =
    "min-h-11 w-full rounded-chip border border-white/15 bg-navy-900/60 px-4 py-2.5 text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none";

function Field({
    field,
    value,
    error,
    onChange,
}: {
    field: FormField;
    value: string;
    error?: string;
    onChange: (value: string) => void;
}) {
    const id = `field-${field.id}`;
    const errorId = `${id}-error`;
    const common = {
        id,
        name: field.id,
        value,
        onChange: (
            event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
        ) => onChange(event.target.value),
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error ? errorId : undefined,
        className: inputClasses,
    };

    return (
        <div>
            <label htmlFor={id} className="mb-1.5 block text-sm font-bold">
                {field.label}
                {field.required ? <span aria-hidden="true" className="text-brand"> *</span> : null}
            </label>
            {field.type === "select" ? (
                <select {...common} required={field.required}>
                    <option value="">اختر…</option>
                    {field.options?.map((option) => (
                        <option key={option} value={option}>
                            {option}
                        </option>
                    ))}
                </select>
            ) : field.type === "textarea" ? (
                <textarea
                    {...common}
                    rows={4}
                    placeholder={field.placeholder}
                    required={field.required}
                />
            ) : (
                <input
                    {...common}
                    type={field.type}
                    inputMode={field.type === "tel" ? "tel" : field.type === "number" ? "numeric" : undefined}
                    placeholder={field.placeholder}
                    autoComplete={field.autoComplete}
                    dir={field.dir}
                    required={field.required}
                />
            )}
            {field.hint && !error ? (
                <p className="mt-1 text-xs text-ink-muted">{field.hint}</p>
            ) : null}
            {error ? (
                <p id={errorId} role="alert" className="mt-1 text-sm text-red-300">
                    {error}
                </p>
            ) : null}
        </div>
    );
}

type SubmissionResult = {
    reference: string;
    stored: "database" | "local";
};

export function RegistrationForm({ def }: { def: RegistrationFormDef }) {
    const [values, setValues] = useState<FormValues>({});
    const [privacy, setPrivacy] = useState(false);
    const [guardian, setGuardian] = useState(false);
    const [errors, setErrors] = useState<FormErrors>({});
    const [result, setResult] = useState<SubmissionResult | null>(null);
    const [submitting, setSubmitting] = useState(false);
    // Honeypot: real visitors never see or fill this; bots that do are
    // rejected server-side.
    const [website, setWebsite] = useState("");

    const age = Number((values.age ?? "").trim());
    const isMinor = def.asksAge && Number.isInteger(age) && age > 0 && age < 18;

    function saveLocally(): string {
        const ref = `${def.id}-${Date.now().toString(36).toUpperCase()}`;
        try {
            const existing = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown[];
            existing.push({
                ref,
                form: def.id,
                values,
                guardianConsent: isMinor ? guardian : undefined,
                savedAt: new Date().toISOString(),
            });
            localStorage.setItem(STORAGE_KEY, JSON.stringify(existing));
        } catch {
            // Storage may be unavailable (private mode); the reference is
            // still shown so the visitor can quote it when contacting us.
        }
        return ref;
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const nextErrors = validateSubmission(def, values, { privacy, guardian });
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0) return;

        setSubmitting(true);
        try {
            const response = await fetch("/api/registrations", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    form: def.id,
                    values,
                    privacy,
                    guardian,
                    website,
                }),
            });
            const data = (await response.json().catch(() => null)) as {
                stored?: string;
                reference?: string;
                errors?: FormErrors;
            } | null;
            if (response.status === 201 && data?.stored === "database" && data.reference) {
                setResult({ reference: data.reference, stored: "database" });
                return;
            }
            if (response.status === 400 && data?.errors) {
                // Server-side validation disagreed: show its errors, save nothing.
                setErrors(data.errors);
                return;
            }
            // Database not configured / unavailable / rate limited: explicit
            // device-only fallback, never a fake "received" message.
            setResult({ reference: saveLocally(), stored: "local" });
        } catch {
            // Network failure: same explicit device-only fallback.
            setResult({ reference: saveLocally(), stored: "local" });
        } finally {
            setSubmitting(false);
        }
    }

    if (result) {
        const inDatabase = result.stored === "database";
        return (
            <Card variant="solid" className="p-6 text-center sm:p-8">
                <p className="text-2xl font-bold">
                    {inDatabase ? "وصل طلبك ✅" : "اتحفظ طلبك على جهازك بس"}
                </p>
                <p className="mx-auto mt-3 max-w-md leading-8 text-ink-soft">
                    {inDatabase
                        ? "طلبك اتسجل عندنا وهيتراجع، وهنكلمك على الرقم اللي سيبته. بياناتك لا تُنشر علنًا أبدًا. احتفظ بالرقم المرجعي واذكره عند التواصل معنا."
                        : "قاعدة البيانات غير مربوطة أو الإرسال ما تمش حاليًا، فطلبك محفوظ على هذا الجهاز فقط ولسه ما وصلش للإدارة. بياناتك لا تُنشر علنًا. احتفظ بالرقم المرجعي واذكره عند التواصل معنا، أو جرّب الإرسال مرة أخرى بعد شوية."}
                </p>
                <p dir="ltr" className="mt-4 inline-block break-all rounded-chip bg-white/10 px-4 py-2 font-mono font-bold">
                    {result.reference}
                </p>
                <div className="mt-6">
                    <Button
                        variant="secondary"
                        onClick={() => {
                            setValues({});
                            setPrivacy(false);
                            setGuardian(false);
                            setResult(null);
                        }}
                    >
                        إرسال طلب آخر
                    </Button>
                </div>
            </Card>
        );
    }

    return (
        <Card variant="solid" className="p-5 sm:p-8">
            <form onSubmit={(event) => void handleSubmit(event)} noValidate className="grid gap-5 sm:grid-cols-2">
                <div aria-hidden="true" className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden">
                    <label>
                        اترك الحقل ده فاضي
                        <input
                            type="text"
                            name="website"
                            tabIndex={-1}
                            autoComplete="off"
                            value={website}
                            onChange={(event) => setWebsite(event.target.value)}
                        />
                    </label>
                </div>
                {def.fields.map((field) => (
                    <div key={field.id} className={field.type === "textarea" ? "sm:col-span-2" : ""}>
                        <Field
                            field={field}
                            value={values[field.id] ?? ""}
                            error={errors[field.id]}
                            onChange={(value) => setValues((prev) => ({ ...prev, [field.id]: value }))}
                        />
                    </div>
                ))}

                {isMinor ? (
                    <div className="sm:col-span-2">
                        <label className="flex items-start gap-3 rounded-chip border border-brand/40 bg-brand/10 p-4">
                            <input
                                type="checkbox"
                                checked={guardian}
                                onChange={(event) => setGuardian(event.target.checked)}
                                className="mt-1 size-5 shrink-0 accent-orange-500"
                            />
                            <span className="leading-7">
                                أنا ولي أمر المتقدم، وأوافق على تسجيله والتواصل معي بخصوص
                                هذا الطلب. لن تُنشر بياناته علنًا.
                            </span>
                        </label>
                        {errors.guardian ? (
                            <p role="alert" className="mt-1 text-sm text-red-300">
                                {errors.guardian}
                            </p>
                        ) : null}
                    </div>
                ) : null}

                <div className="sm:col-span-2">
                    <label className="flex items-start gap-3">
                        <input
                            type="checkbox"
                            checked={privacy}
                            onChange={(event) => setPrivacy(event.target.checked)}
                            className="mt-1 size-5 shrink-0 accent-orange-500"
                        />
                        <span className="leading-7 text-ink-soft">
                            أوافق على{" "}
                            <Link href={routes.privacy} className="font-bold text-brand hover:underline">
                                سياسة الخصوصية
                            </Link>
                            . بياناتي تُستخدم للتواصل والمراجعة فقط، ولا يُنشر رقم موبايلي
                            أو اسمي الكامل علنًا، وأي نشر يكون بعد المراجعة.
                        </span>
                    </label>
                    {errors.privacy ? (
                        <p role="alert" className="mt-1 text-sm text-red-300">
                            {errors.privacy}
                        </p>
                    ) : null}
                </div>

                <div className="sm:col-span-2">
                    <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={submitting}>
                        {submitting ? "جارٍ الإرسال…" : def.submitLabel}
                    </Button>
                </div>
            </form>
        </Card>
    );
}
