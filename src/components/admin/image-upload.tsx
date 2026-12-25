"use client";

import { useRef, useState } from "react";
import { Field, inputClasses } from "./ui";

// Image upload from the admin's device (demo storage model): the file is
// validated, downscaled in the browser and stored as a data URL in the
// entity field, which the dashboard repository persists on this device.
// LIMIT (honest): without a backend/object storage this does NOT publish
// to all visitors — it shows on this device and in the dashboard; the
// planned Postgres + object-storage phase makes uploads global.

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
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    error?: string;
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
            hint="ارفع صورة من جهازك أو الصق رابطًا. ممنوع صور فيها بنات أو نساء نهائيًا، ومسؤولية المحتوى على الرافع. الحفظ الحالي على هذا الجهاز (وضع عرض) لحين ربط التخزين السحابي."
        >
            <div className="flex flex-col gap-3">
                {value ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={value}
                        alt="معاينة الصورة"
                        className="h-28 w-full rounded-card border border-white/10 object-cover"
                    />
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => inputRef.current?.click()}
                        className="min-h-11 rounded-chip bg-brand px-4 font-bold text-white transition-colors hover:bg-brand/85"
                    >
                        رفع صورة من الجهاز
                    </button>
                    {value ? (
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
