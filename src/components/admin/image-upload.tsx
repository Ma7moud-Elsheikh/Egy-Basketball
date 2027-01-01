"use client";

import { useRef, useState } from "react";
import {
    IMAGE_REPLACE_EFFECT,
    imageUploadButtonLabel,
    shouldCommitImageUrl,
} from "./image-upload-state";
import { ConfirmDeleteButton, Field, inputClasses } from "./ui";

// Image upload from the admin's device: the file is validated and
// downscaled in the browser, then uploaded to cloud file storage on
// the client's account via /api/admin/upload (Vercel Blob when
// BLOB_READ_WRITE_TOKEN is configured) and the returned https URL is
// saved in the entity field, publishing to all visitors. Without the
// token the endpoint answers 503 and NOTHING is saved — there is no
// data-URL fallback (it wrote the image into Postgres and published
// it while claiming device-only). The admin pastes an https URL or
// connects cloud storage on the client's account.

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_DIMENSION = 1600;
const ALLOWED = ["image/png", "image/jpeg", "image/webp", "image/gif"];

async function fileToDataUrl(file: File): Promise<string> {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 800 * 1024) {
        return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.85);
}

export function ImageUploadField({
    label,
    value,
    onChange,
    error,
    confirmRemoveEffect,
    hint,
    defaultPreviewUrl,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    error?: string;
    /** Override the policy hint; pass "" where the page states it once. */
    hint?: string;
    /** Current default image shown (labelled) while no upload overrides it. */
    defaultPreviewUrl?: string;
    /**
     * Set only where removing the image persists immediately (banner
     * overrides): removal then asks for confirmation spelling out this
     * effect. Inside entity forms the field is unsaved until submit and
     * cancelling the form discards it, so no confirmation is asked.
     */
    confirmRemoveEffect?: string;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [localError, setLocalError] = useState<string | null>(null);
    const isDataUrl = value.startsWith("data:image/");
    // The pasted URL is a draft until blur / «تطبيق الرابط»: committing
    // on every keystroke used to replace the live banner with each
    // half-typed character. The draft resyncs whenever the saved
    // value changes from outside (upload, removal).
    const [urlDraft, setUrlDraft] = useState(isDataUrl ? "" : value);
    const [lastValue, setLastValue] = useState(value);
    if (value !== lastValue) {
        setLastValue(value);
        setUrlDraft(isDataUrl ? "" : value);
    }
    const urlDirty = shouldCommitImageUrl(urlDraft, isDataUrl ? "" : value, Boolean(confirmRemoveEffect));
    function commitUrl() {
        if (urlDirty) onChange(urlDraft.trim());
    }

    async function onFile(file: File | undefined) {
        setLocalError(null);
        if (!file) return;
        if (!ALLOWED.includes(file.type)) {
            setLocalError("نوع الصورة غير مدعوم. اختر PNG أو JPG أو WebP أو GIF.");
            return;
        }
        if (file.size > MAX_BYTES) {
            setLocalError("الصورة أكبر من 5 ميجا. اختر صورة أصغر.");
            return;
        }
        try {
            const dataUrl = await fileToDataUrl(file);
            const blob = await (await fetch(dataUrl)).blob();
            const form = new FormData();
            form.append("file", new File([blob], file.name, { type: blob.type || file.type }));
            const response = await fetch("/api/admin/upload", { method: "POST", body: form });
            const payload: unknown = await response.json().catch(() => null);
            const url =
                typeof payload === "object" && payload !== null
                    ? (payload as { url?: unknown }).url
                    : null;
            if (response.ok && typeof url === "string") {
                onChange(url);
                return;
            }
            // Cloud storage not configured / failed: save NOTHING and
            // say so. The previous value (if any) stays untouched.
            const serverError =
                typeof payload === "object" && payload !== null
                    ? (payload as { error?: unknown }).error
                    : null;
            setLocalError(
                typeof serverError === "string"
                    ? serverError
                    : "تعذّر رفع الصورة لتخزين الملفات السحابي، فلم تُحفظ الصورة أصلًا. حاول مرة أخرى أو الصق رابط صورة https جاهز.",
            );
        } catch {
            setLocalError("تعذّرت قراءة الصورة. جرّب صورة أخرى.");
        }
    }

    return (
        <Field
            label={label}
            error={localError ?? error}
            hint={
                hint ??
                "ارفع صورة من جهازك أو الصق رابطًا. ممنوع صور فيها بنات أو نساء نهائيًا، ومسؤولية المحتوى على الرافع. الصورة المرفوعة بتترفع لتخزين الملفات السحابي وبتتنشر لكل الزوار، وقاعدة البيانات بتحفظ رابطها فقط. لو التخزين السحابي مش مربوط الرفع هيترفض ومش هيتحفظ أي حاجة — الصق رابط https جاهز وقتها."
            }
        >
            <div className="flex flex-col gap-3">
                {value ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={value}
                        alt="معاينة الصورة المرفوعة"
                        className="h-28 w-full rounded-card border border-white/10 object-cover"
                    />
                ) : defaultPreviewUrl ? (
                    <span className="relative block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={defaultPreviewUrl}
                            alt="معاينة البانر الافتراضي الحالي"
                            loading="lazy"
                            className="h-28 w-full rounded-card border border-white/10 object-cover"
                        />
                        <span className="absolute bottom-2 start-2 rounded-chip bg-navy-950/75 px-2 py-0.5 text-xs font-bold text-ink">
                            البانر الافتراضي الحالي
                        </span>
                    </span>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => inputRef.current?.click()}
                        className="min-h-11 rounded-chip bg-brand px-4 font-bold text-white transition-colors hover:bg-brand/85"
                    >
                        {imageUploadButtonLabel(value, Boolean(confirmRemoveEffect))}
                    </button>
                    {value && confirmRemoveEffect ? (
                        <ConfirmDeleteButton
                            buttonLabel="حذف البانر المرفوع"
                            className="min-h-11 rounded-chip border border-white/15 px-4 font-medium text-ink-muted transition-colors hover:text-ink"
                            title={`إزالة صورة «${label}»؟`}
                            description={<p>{confirmRemoveEffect}</p>}
                            confirmLabel="أيوه، شيلها"
                            onConfirm={() => onChange("")}
                        />
                    ) : value ? (
                        <button
                            type="button"
                            onClick={() => onChange("")}
                            className="min-h-11 rounded-chip border border-white/15 px-4 font-medium text-ink-muted transition-colors hover:text-ink"
                        >
                            إزالة الصورة
                        </button>
                    ) : null}
                    <input
                        ref={inputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(event) => void onFile(event.target.files?.[0])}
                    />
                </div>
                {confirmRemoveEffect ? (
                    <p className="text-sm leading-7 text-ink-soft">{IMAGE_REPLACE_EFFECT}</p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                    <input
                        type="url"
                        dir="ltr"
                        placeholder="https://… أو اتركه فارغًا بعد الرفع"
                        value={urlDraft}
                        onChange={(event) => setUrlDraft(event.target.value)}
                        onBlur={commitUrl}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                event.preventDefault();
                                commitUrl();
                            }
                        }}
                        className={`${inputClasses} min-w-56 flex-1 text-start`}
                    />
                    <button
                        type="button"
                        onClick={commitUrl}
                        disabled={!urlDirty}
                        className="min-h-11 rounded-chip border border-white/15 px-4 font-medium text-ink-muted transition-colors hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        تطبيق الرابط
                    </button>
                </div>
                {urlDirty ? (
                    <p className="text-sm font-bold text-amber-300">
                        الرابط لسه ما اتطبقش — دوس «تطبيق الرابط» أو اخرج من الحقل عشان يتحفظ.
                    </p>
                ) : null}
            </div>
        </Field>
    );
}
