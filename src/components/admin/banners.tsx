"use client";

import { useEffect, useState } from "react";
import { BANNER_OVERRIDES_KEY, readBannerOverrides } from "@/components/ui/banner-override";
import {
    SERVICE_BANNER_SLOTS,
    ZONE_BANNER_SLOTS,
    bannerPlacementSummary,
    unknownBannerKeys,
    type BannerSlot,
} from "@/lib/banner-slots";
import { fetchAdminContent, saveAdminContent } from "./content-client";
import { ImageUploadField } from "./image-upload";
import { PageHeader } from "./ui";

const REMOVE_EFFECT =
    "البانر المرفوع هيتشال فورًا ويرجع العرض للبانر الافتراضي لكل الزوار، ومفيش تراجع بعده. تقدر ترفع صورة تانية في أي وقت.";

// Zone + service banner uploads, saved to Neon (banner_overrides) and
// published to all visitors. LocalStorage is only the honest fallback
// when the database/tables are unavailable. The slots come from the
// shared registry (lib/banner-slots.ts): every slot here has a real
// display site, and each field states where its banner appears.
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

    const orphanKeys = unknownBannerKeys(overrides);

    function slotField(slot: BannerSlot) {
        return (
            <ImageUploadField
                key={slot.key}
                label={slot.label}
                value={overrides[slot.key] ?? ""}
                onChange={(value) => set(slot.key, value)}
                confirmRemoveEffect={REMOVE_EFFECT}
                hint={bannerPlacementSummary(slot)}
                defaultPreviewUrl={slot.defaultImage}
            />
        );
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
                    {ZONE_BANNER_SLOTS.map(slotField)}
                </div>
            </section>
            <section className="flex flex-col gap-4">
                <h2 className="font-display text-xl">بانرات الخدمات</h2>
                <div className="grid gap-4 md:grid-cols-2">
                    {SERVICE_BANNER_SLOTS.map(slotField)}
                </div>
            </section>
            {orphanKeys.length > 0 ? (
                <section className="flex flex-col gap-4">
                    <h2 className="font-display text-xl">خانات محفوظة بلا موضع عرض</h2>
                    <p className="rounded-card border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm leading-7 text-ink">
                        الخانات دي محفوظة من قبل لكن مفيش أي صفحة بتعرضها، فهي مش ظاهرة لأي
                        زائر. مش هنمسحها لوحدنا: احذفها بنفسك لو مش محتاجها، أو سيبها محفوظة
                        زي ما هي.
                    </p>
                    <div className="grid gap-4 md:grid-cols-2">
                        {orphanKeys.map((key) => (
                            <ImageUploadField
                                key={key}
                                label={`خانة قديمة: ${key}`}
                                value={overrides[key] ?? ""}
                                onChange={(value) => set(key, value)}
                                confirmRemoveEffect={REMOVE_EFFECT}
                                hint="مواضع الظهور: لا يوجد — هذه الخانة لا تظهر في أي صفحة."
                            />
                        ))}
                    </div>
                </section>
            ) : null}
        </div>
    );
}
