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
// INTERNAL NOTE: no backend exists yet, so a valid submission is stored
// only in this browser's localStorage under one key, ready to be swapped
// for a real API call later. The visitor copy stays honest about that:
// it says the request was saved on this device and shows a reference,
// without claiming a team received it.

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

export function RegistrationForm({ def }: { def: RegistrationFormDef }) {
    const [values, setValues] = useState<FormValues>({});
    const [privacy, setPrivacy] = useState(false);
    const [guardian, setGuardian] = useState(false);
    const [errors, setErrors] = useState<FormErrors>({});
    const [reference, setReference] = useState<string | null>(null);

    const age = Number((values.age ?? "").trim());
    const isMinor = def.asksAge && Number.isInteger(age) && age > 0 && age < 18;

    function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const nextErrors = validateSubmission(def, values, { privacy, guardian });
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0) return;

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
        setReference(ref);
    }

    if (reference) {
        return (
            <Card variant="solid" className="p-6 text-center sm:p-8">
                <p className="text-2xl font-bold">تم حفظ طلبك بنجاح ✅</p>
                <p className="mx-auto mt-3 max-w-md leading-8 text-ink-soft">
                    طلبك محفوظ على هذا الجهاز برقم مرجعي، وبياناتك لا تُنشر علنًا.
                    احتفظ بالرقم المرجعي واذكره عند التواصل معنا.
                </p>
                <p dir="ltr" className="mt-4 inline-block rounded-chip bg-white/10 px-4 py-2 font-mono font-bold">
                    {reference}
                </p>
                <div className="mt-6">
                    <Button
                        variant="secondary"
                        onClick={() => {
                            setValues({});
                            setPrivacy(false);
                            setGuardian(false);
                            setReference(null);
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
            <form onSubmit={handleSubmit} noValidate className="grid gap-5 sm:grid-cols-2">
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
                    <Button type="submit" size="lg" className="w-full sm:w-auto">
                        {def.submitLabel}
                    </Button>
                </div>
            </form>
        </Card>
    );
}
