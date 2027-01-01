"use client";

import { useEffect, useState } from "react";
import { BANNER_OVERRIDES_KEY, readBannerOverrides } from "@/components/ui/banner-override";
import {
    SERVICE_BANNER_SLOTS,
    ZONE_BANNER_SLOTS,
    bannerPlacementSummary,
    unknownBannerKeys,
    unpublishedLocalBanners,
    type BannerSlot,
} from "@/lib/banner-slots";
import { fetchAdminContent, saveAdminContent } from "./content-client";
import { ImageUploadField } from "./image-upload";
import { PageHeader } from "./ui";

const REMOVE_EFFECT =
    "البانر المرفوع هيتشال فورًا ويرجع العرض للبانر الافتراضي لكل الزوار، ومفيش تراجع بعده. تقدر ترفع صورة تانية في أي وقت.";

// Zone + service banner uploads, saved to Neon (banner_overrides) and
// published to all visitors. LocalStorage is only the honest fallback
// when the database/tables are unavailable.
//
// Round 4 root cause (2027-01-01): this screen used to seed its state
// from localStorage and treat "database mode not resolved yet"
// (dbMode === null, while the slow dashboard seed/content fetch was
// still in flight) as local mode. A banner saved in that window went
// to localStorage only, the dashboard kept showing it as saved
// (delete button and all), and the public API honestly returned {}
// from an empty table. Editing is now gated until the database state
// is known, database state is the only thing presented as saved, and
// pre-existing local-only banners are surfaced as unpublished with an
// explicit publish action instead of masquerading as live.
export function AdminBanners() {
    const [overrides, setOverrides] = useState<Record<string, string>>({});
    const [dbMode, setDbMode] = useState<boolean | null>(null);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [localOnly, setLocalOnly] = useState<Record<string, string>>({});
    const [publishingLocal, setPublishingLocal] = useState(false);

    useEffect(() => {
        let cancelled = false;
        fetchAdminContent("banners").then((content) => {
            if (cancelled) return;
            const local = readBannerOverrides();
            if (content?.configured && content.banners !== null) {
                setDbMode(true);
                setOverrides(content.banners);
                // Local banners that are not in the database are NOT
                // live. Surface them instead of silently dropping or
                // presenting them as saved.
                setLocalOnly(unpublishedLocalBanners(local, content.banners));
            } else {
                setDbMode(false);
                setOverrides(local);
            }
        });
        return () => {
            cancelled = true;
        };
    }, []);

    function set(key: string, value: string) {
        if (dbMode === null) {
            setSaveError("لسه بنتحقق من حالة قاعدة البيانات، استنى لحظة وحاول تاني.");
            return;
        }
        const previous = overrides;
        const next = { ...overrides };
        if (value) next[key] = value;
        else delete next[key];
        setOverrides(next);
        if (dbMode) {
            saveAdminContent("banners", next).then((result) => {
                if (result.ok) {
                    setSaveError(null);
                } else {
                    // Never present a refused save as saved.
                    setOverrides(previous);
                    setSaveError(result.error ?? "تعذّر الحفظ.");
                }
            });
        } else {
            try {
                window.localStorage.setItem(BANNER_OVERRIDES_KEY, JSON.stringify(next));
            } catch {
                // Quota exceeded: keep UI state, user sees preview only.
            }
        }
    }

    async function publishLocalOnly() {
        if (!dbMode || publishingLocal) return;
        setPublishingLocal(true);
        const merged = { ...overrides, ...localOnly };
        const result = await saveAdminContent("banners", merged);
        setPublishingLocal(false);
        if (result.ok) {
            setOverrides(merged);
            setLocalOnly({});
            setSaveError(null);
            try {
                window.localStorage.removeItem(BANNER_OVERRIDES_KEY);
            } catch {
                // Best effort: database state wins on next load anyway.
            }
        } else {
            setSaveError(result.error ?? "تعذّر نشر البانرات المحلية.");
        }
    }

    const orphanKeys = unknownBannerKeys(overrides);
    const localOnlyCount = Object.keys(localOnly).length;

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
            {dbMode === null ? (
                <p
                    role="status"
                    className="rounded-card border border-white/10 bg-white/5 px-4 py-3 text-sm leading-7 text-ink"
                >
                    جارٍ التحقق من حالة قاعدة البيانات قبل تفعيل تعديل البانرات، عشان أي حفظ يروح
                    لقاعدة البيانات فعلًا ومش لجهازك بس.
                </p>
            ) : null}
            {dbMode === false ? (
                <p className="rounded-card border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm leading-7 text-ink">
                    قاعدة البيانات أو جداول البانرات غير متاحة حاليًا، فالحفظ على هذا الجهاز فقط ومش
                    هيظهر لباقي الزوار. شغّل npm run db:migrate ثم حدّث الصفحة.
                </p>
            ) : null}
            {dbMode && localOnlyCount > 0 ? (
                <div className="rounded-card border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm leading-7 text-ink">
                    <p>
                        فيه {localOnlyCount} بانر محفوظ على الجهاز ده بس ومش منشور للزوار (اتحفظ
                        قبل كده من غير ما يوصل قاعدة البيانات). البانرات المعروضة تحت هي المنشورة
                        فعلًا.
                    </p>
                    <button
                        type="button"
                        onClick={publishLocalOnly}
                        disabled={publishingLocal}
                        className="mt-2 inline-flex min-h-11 items-center rounded-chip bg-white/10 px-4 text-sm font-medium text-ink hover:bg-white/20 disabled:opacity-50"
                    >
                        {publishingLocal
                            ? "جارٍ النشر..."
                            : "نشر البانرات المحلية في قاعدة البيانات"}
                    </button>
                </div>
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
            <fieldset disabled={dbMode === null} className="contents">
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
            </fieldset>
        </div>
    );
}
