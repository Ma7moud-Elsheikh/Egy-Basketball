"use client";

import { useEffect, useState } from "react";
import { BANNER_OVERRIDES_KEY, readBannerOverrides } from "@/components/ui/banner-override";
import { zoneBannerByGovernorateName } from "@/lib/cinematic-banners";
import { fetchAdminContent, saveAdminContent } from "./content-client";
import { ImageUploadField } from "./image-upload";
import { PageHeader } from "./ui";

const REMOVE_EFFECT =
    "البانر المرفوع هيتشال فورًا ويرجع العرض للبانر الافتراضي لكل الزوار، ومفيش تراجع بعده. تقدر ترفع صورة تانية في أي وقت.";

// Zone + service banner uploads, saved to Neon (banner_overrides) and
// published to all visitors. LocalStorage is only the honest fallback
// when the database/tables are unavailable.
const ZONES: [string, string][] = [
    ["القاهرة", "gov-93019aa0"],
    ["الإسكندرية", "gov-a26da63f"],
    ["الجيزة", "gov-593d7ba1"],
    ["الشرقية", "gov-70eaaa7f"],
    ["الغربية", "gov-12aecc71"],
    ["أسيوط", "gov-d9089b01"],
    ["قنا", "gov-b9f26db1"],
    ["الدقهلية", "gov-c4e48a82"],
    ["الإسماعيلية", "gov-20c0f2ee"],
    ["البحيرة", "gov-b7530320"],
    ["بورسعيد", "gov-611cd8e7"],
];
const SERVICES: [string, string][] = [
    ["أكاديمية العودة للسلة", "/images/services/academy.webp"],
    ["ارجع للباسكت", "/images/services/return-to-basket.webp"],
    ["سجّل نفسك في الدليل", "/images/services/register-directory.webp"],
    ["سجّل ملعبك أو أكاديميتك", "/images/services/register-venue.webp"],
    ["الفرص", "/images/services/opportunities.webp"],
    ["تعلّم كرة السلة", "/images/services/learn.webp"],
];

export function AdminBanners() {
    const [overrides, setOverrides] = useState<Record<string, string>>(() =>
        typeof window === "undefined" ? {} : readBannerOverrides(),
    );
    const [dbMode, setDbMode] = useState<boolean | null>(null);
    const [saveError, setSaveError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        fetchAdminContent().then((content) => {
            if (cancelled) return;
            if (content?.configured && content.banners !== null) {
                setDbMode(true);
                setOverrides(content.banners);
            } else {
                setDbMode(false);
            }
        });
        return () => {
            cancelled = true;
        };
    }, []);

    function set(key: string, value: string) {
        const next = { ...overrides };
        if (value) next[key] = value;
        else delete next[key];
        setOverrides(next);
        if (dbMode) {
            saveAdminContent("banners", next).then((result) => {
                setSaveError(result.ok ? null : (result.error ?? "تعذّر الحفظ."));
            });
        } else {
            try {
                window.localStorage.setItem(BANNER_OVERRIDES_KEY, JSON.stringify(next));
            } catch {
                // Quota exceeded: keep UI state, user sees preview only.
            }
        }
    }

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="بانرات المناطق والخدمات"
                description="ارفع بانر من جهازك لكل منطقة وخدمة. البانر بيتحفظ في قاعدة البيانات وبيظهر لكل الزوار فورًا."
            />
            {dbMode === false ? (
                <p className="rounded-card border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm leading-7 text-ink">
                    قاعدة البيانات أو جداول البانرات غير متاحة حاليًا، فالحفظ على هذا الجهاز فقط ومش
                    هيظهر لباقي الزوار. شغّل npm run db:migrate ثم حدّث الصفحة.
                </p>
            ) : null}
            {saveError ? (
                <p
                    role="alert"
                    className="rounded-card border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm leading-7 text-ink"
                >
                    {saveError}
                </p>
            ) : null}
            <p className="rounded-card border border-white/10 bg-white/5 px-4 py-3 text-sm leading-7 text-ink-soft">
                ارفع صورة من جهازك أو الصق رابطًا. ممنوع صور فيها بنات أو نساء نهائيًا، ومسؤولية
                المحتوى على الرافع. كل خانة بتعرض معاينة البانر الحالي، وحذف البانر المرفوع بيرجّع
                الافتراضي بعد تأكيد.
            </p>
            <section className="flex flex-col gap-4">
                <h2 className="font-display text-xl">بانرات المناطق</h2>
                <div className="grid gap-4 md:grid-cols-2">
                    {ZONES.map(([name, slug]) => (
                        <ImageUploadField
                            key={slug}
                            label={`بانر منطقة ${name}`}
                            value={overrides[`zone:${slug}`] ?? ""}
                            onChange={(value) => set(`zone:${slug}`, value)}
                            confirmRemoveEffect={REMOVE_EFFECT}
                            hint=""
                            defaultPreviewUrl={zoneBannerByGovernorateName[name]}
                        />
                    ))}
                </div>
            </section>
            <section className="flex flex-col gap-4">
                <h2 className="font-display text-xl">بانرات الخدمات</h2>
                <div className="grid gap-4 md:grid-cols-2">
                    {SERVICES.map(([title, defaultUrl]) => (
                        <ImageUploadField
                            key={title}
                            label={`بانر خدمة ${title}`}
                            value={overrides[`service:${title}`] ?? ""}
                            onChange={(value) => set(`service:${title}`, value)}
                            confirmRemoveEffect={REMOVE_EFFECT}
                            hint=""
                            defaultPreviewUrl={defaultUrl}
                        />
                    ))}
                </div>
            </section>
        </div>
    );
}
