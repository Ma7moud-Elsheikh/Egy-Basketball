"use client";

import { useRef, useState } from "react";
import { ConfirmDeleteButton, Field, inputClasses } from "./ui";

// Image upload from the admin's device: the file is validated,
// downscaled in the browser and stored as a data URL in the entity
// field, persisted on this device.
// LIMIT (honest, also stated in the UI hint): Postgres does not store
// image files here — the media_assets table holds only a path/URL
// reference. Real global uploads need cloud file/object storage
// (e.g. Vercel Blob, Cloudinary, S3): upload the file there, save the
// returned URL in the entity field and register it in media_assets.
// Until that exists, an uploaded image does NOT publish to all
// visitors; it shows on this device and in the dashboard only. See
// docs/DATABASE_SETUP.md. Pasting an already-hosted https URL is the
// only way an image is visible to everyone today.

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
            onChange(await fileToDataUrl(file));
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
                "ارفع صورة من جهازك أو الصق رابطًا. ممنوع صور فيها بنات أو نساء نهائيًا، ومسؤولية المحتوى على الرافع. تنبيه: الصورة المرفوعة من الجهاز بتتحفظ على الجهاز ده بس ومش بتتنشر لكل الزوار، لأن قاعدة البيانات بتحفظ رابط الصورة فقط ومحتاجين تخزين ملفات سحابي لرفع الصور نفسها. الصورة اللي هتظهر للكل دلوقتي هي اللي ليها رابط https جاهز ومستضاف بره."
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
                        رفع صورة من الجهاز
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
                <input
                    type="url"
                    dir="ltr"
                    placeholder="https://… أو اتركه فارغًا بعد الرفع"
                    value={isDataUrl ? "" : value}
                    onChange={(event) => onChange(event.target.value)}
                    className={`${inputClasses} text-start`}
                />
            </div>
        </Field>
    );
}
