"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
    AGE_BANDS,
    academyToCsv,
    canPublishPlay,
    countBy,
    displayEmail,
    displayPhone,
    duplicateNameIds,
    filterAcademy,
    isDemoRecord,
    loadRegistrationsState,
    maskPhone,
    minorNeedsConsent,
    newRequestsCount,
    playAgeState,
    playToCsv,
    publicDisplayName,
    saveRegistrationsState,
    type AcademyRequest,
    type GeneralStatus,
    type PlayRegistration,
    type RegistrationsState,
} from "@/lib/admin/registrations";
import { routes } from "@/lib/routes";
import { containsContactDetails } from "@/lib/sanitize-public";
import { fetchAdminContent, saveAdminContent } from "./content-client";
import { ConfirmDeleteButton, PageHeader, inputClasses } from "./ui";

// Registrations section: the client's three tabs (academy requests /
// opportunities / stories-play) inside our dashboard under the same
// password — no separate key.
//
// Storage modes (stated in a banner, never silent): when DATABASE_URL
// is configured on the server, academy/opportunities/play/general come
// from Postgres via /api/admin/registrations and every management
// action is saved there; database records are NOT copied into
// localStorage. Without a database (or when it is unreachable) the
// section falls back to this device's local state, demo seed included
// and badged «بيانات تجريبية» with masked phone/email. Weekly attendance
// lives in Neon too (weekly_attendance via /api/admin/content);
// pending player edits and the edit log stay local (banner says so).

type Tab = "academy" | "opportunities" | "play";
const PAGE_SIZE = 10;

function downloadCsv(filename: string, csv: string) {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

function Badge({
    children,
    tone = "muted",
}: {
    children: React.ReactNode;
    tone?: "muted" | "warn" | "brand" | "ok";
}) {
    const tones = {
        muted: "border-white/15 text-ink-soft",
        warn: "border-amber/50 bg-amber/10 text-amber",
        brand: "border-brand/50 bg-brand/10 text-brand",
        ok: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300",
    } as const;
    return (
        <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${tones[tone]}`}
        >
            {children}
        </span>
    );
}

function DemoBadge({ id }: { id: string }) {
    if (!isDemoRecord(id)) return null;
    return <Badge tone="warn">بيانات تجريبية</Badge>;
}

function Field({ label, value }: { label: string; value?: string | number }) {
    if (value === undefined || value === "") return null;
    return (
        <p className="text-sm text-ink-soft">
            <span className="text-ink-soft">{label}: </span>
            <span className="break-words font-medium text-ink">{value}</span>
        </p>
    );
}

type StorageMode = "database" | "local";

export function RegistrationsScreen() {
    const [state, setState] = useState<RegistrationsState | null>(null);
    const [mode, setMode] = useState<StorageMode>("local");
    const [modeError, setModeError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [tab, setTab] = useState<Tab>("academy");
    const [query, setQuery] = useState("");
    const [area, setArea] = useState("");
    const [level, setLevel] = useState("");
    const [gender, setGender] = useState<"" | "male" | "female">("");
    const [ageBandFilter, setAgeBandFilter] = useState("");
    const [sortNewest, setSortNewest] = useState(true);
    const [page, setPage] = useState(1);
    // Real server pagination (Stage 3): totals per collection and the
    // next page to load; nothing is silently capped anymore.
    const [totals, setTotals] = useState<Record<string, number>>({});
    const [loadedPages, setLoadedPages] = useState<Record<string, number>>({});
    const [loadingMore, setLoadingMore] = useState<string | null>(null);

    async function load() {
        try {
            const response = await fetch("/api/admin/registrations", {
                cache: "no-store",
            });
            const data = (await response.json().catch(() => null)) as {
                configured?: boolean;
                academy?: RegistrationsState["academy"];
                opportunities?: RegistrationsState["opportunities"];
                play?: RegistrationsState["play"];
                general?: RegistrationsState["general"];
                pagination?: Record<string, { page: number; total: number }>;
                error?: string;
            } | null;
            if (response.ok && data?.configured) {
                setMode("database");
                setModeError(null);
                // Weekly attendance from Neon; pending edits / edit log
                // have no tables yet, so they start empty instead of
                // showing demo rows next to real database records.
                const content = await fetchAdminContent("attendance");
                if (data.pagination) {
                    setTotals(
                        Object.fromEntries(
                            Object.entries(data.pagination).map(([k, v]) => [k, v.total]),
                        ),
                    );
                    setLoadedPages(
                        Object.fromEntries(
                            Object.entries(data.pagination).map(([k, v]) => [k, v.page]),
                        ),
                    );
                }
                setState({
                    academy: data.academy ?? [],
                    opportunities: data.opportunities ?? [],
                    play: data.play ?? [],
                    general: data.general ?? [],
                    pendingEdits: [],
                    editLog: [],
                    attendance: content?.attendance ?? [],
                });
                return;
            }
            if (response.ok && data && data.configured === false) {
                setMode("local");
                setModeError(null);
                setState(loadRegistrationsState());
                return;
            }
            throw new Error(data?.error ?? "load failed");
        } catch {
            // Database configured but unreachable (or session expired):
            // explicit local fallback, never a silent empty dashboard.
            setMode("local");
            setModeError(
                "تعذّر تحميل التسجيلات من قاعدة البيانات، فالمعروض دلوقتي بيانات محلية على الجهاز ده بس. جرّب «تحديث» أو سجّل دخول من جديد.",
            );
            setState(loadRegistrationsState());
        }
    }

    useEffect(() => {
        let cancelled = false;
        Promise.resolve().then(() => {
            if (!cancelled) void load();
        });
        return () => {
            cancelled = true;
        };
    }, []);

    function update(next: RegistrationsState) {
        setState(next);
        // Database records (real contact data) are never copied into
        // this browser's localStorage.
        if (mode !== "database") saveRegistrationsState(next);
    }

    /** Saves one management action to Postgres in database mode. */
    async function persist(
        method: "PATCH" | "DELETE",
        body: Record<string, unknown>,
    ): Promise<void> {
        if (mode !== "database") return;
        // Optimistic lock: send the version this tab read for the row.
        const collection = body.collection as string | undefined;
        const id = body.id as string | undefined;
        if (collection && id && body.expectedVersion === undefined && state) {
            const rows = state[collection as keyof RegistrationsState] as
                { id: string; version?: number }[] | undefined;
            const row = Array.isArray(rows) ? rows.find((r) => r.id === id) : undefined;
            if (row && typeof row.version === "number") body.expectedVersion = row.version;
        }
        try {
            const response = await fetch("/api/admin/registrations", {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            });
            const data = (await response.json().catch(() => null)) as {
                error?: string;
                version?: number;
            } | null;
            if (!response.ok) {
                throw new Error(data?.error ?? "save failed");
            }
            // Keep the local copy's version current for the next action.
            if (collection && id && typeof data?.version === "number") {
                setState((current) => {
                    if (!current) return current;
                    const rows = current[collection as keyof RegistrationsState] as {
                        id: string;
                        version?: number;
                    }[];
                    if (!Array.isArray(rows)) return current;
                    return {
                        ...current,
                        [collection]: rows.map((r) =>
                            r.id === id ? { ...r, version: data.version } : r,
                        ),
                    };
                });
            }
            setActionError(null);
        } catch (error) {
            setActionError(
                error instanceof Error && error.message !== "save failed"
                    ? error.message
                    : "تعذّر حفظ التعديل في قاعدة البيانات، فتمت إعادة تحميل البيانات منها.",
            );
            void load();
        }
    }

    const academy = useMemo(() => state?.academy ?? [], [state]);
    const filtered = useMemo(() => {
        const list = filterAcademy(academy, { query, area, level, gender, ageBand: ageBandFilter });
        return [...list].sort((a, b) =>
            sortNewest
                ? b.requestedAt.localeCompare(a.requestedAt)
                : a.requestedAt.localeCompare(b.requestedAt),
        );
    }, [academy, query, area, level, gender, ageBandFilter, sortNewest]);
    const duplicates = useMemo(() => duplicateNameIds(academy), [academy]);
    const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

    if (!state) return <p className="text-ink-soft">جارٍ التحميل…</p>;

    const areas = countBy(academy, (r) => r.area);
    const levels = countBy(academy, (r) => r.level);
    const bands = countBy(academy, (r) =>
        r.age < 13 ? "تحت 13" : r.age < 18 ? "13-17" : r.age < 25 ? "18-24" : "25+",
    );
    const legacyCount = state.play.filter((p) => p.missingFields.length > 0).length;

    function setAcademyStatus(id: string, status: AcademyRequest["status"]) {
        update({
            ...state!,
            academy: state!.academy.map((r) => (r.id === id ? { ...r, status } : r)),
        });
        void persist("PATCH", { collection: "academy", id, patch: { status } });
    }

    function setOpportunityStatus(id: string, status: "pending" | "approved" | "rejected") {
        update({
            ...state!,
            opportunities: state!.opportunities.map((x) => (x.id === id ? { ...x, status } : x)),
        });
        void persist("PATCH", { collection: "opportunities", id, patch: { status } });
    }

    function setGeneralStatus(id: string, status: GeneralStatus) {
        update({
            ...state!,
            general: state!.general.map((g) => (g.id === id ? { ...g, status } : g)),
        });
        void persist("PATCH", { collection: "general", id, patch: { status } });
    }

    function deleteRecord(collection: "academy" | "opportunities" | "general", id: string) {
        update({
            ...state!,
            academy:
                collection === "academy"
                    ? state!.academy.filter((x) => x.id !== id)
                    : state!.academy,
            opportunities:
                collection === "opportunities"
                    ? state!.opportunities.filter((x) => x.id !== id)
                    : state!.opportunities,
            general:
                collection === "general"
                    ? state!.general.filter((x) => x.id !== id)
                    : state!.general,
        });
        void persist("DELETE", { collection, id });
    }

    async function loadMore(collection: "academy" | "opportunities" | "play" | "general") {
        if (mode !== "database" || loadingMore) return;
        const nextPage = (loadedPages[collection] ?? 1) + 1;
        setLoadingMore(collection);
        try {
            const response = await fetch(
                `/api/admin/registrations?collection=${collection}&page=${nextPage}`,
                { cache: "no-store" },
            );
            const data = (await response.json().catch(() => null)) as Record<
                string,
                unknown
            > | null;
            if (!response.ok || !data) throw new Error("load more failed");
            const rows = (data[collection] ?? []) as { id: string }[];
            const meta = (
                data.pagination as Record<string, { page: number; total: number }> | undefined
            )?.[collection];
            setState((current) => {
                if (!current) return current;
                const existing = current[collection] as { id: string }[];
                const seen = new Set(existing.map((r) => r.id));
                return {
                    ...current,
                    [collection]: [...existing, ...rows.filter((r) => !seen.has(r.id))],
                };
            });
            if (meta) {
                setTotals((current) => ({ ...current, [collection]: meta.total }));
                setLoadedPages((current) => ({ ...current, [collection]: meta.page }));
            }
        } catch {
            setActionError("تعذّر تحميل المزيد من التسجيلات. حاول مرة أخرى.");
        } finally {
            setLoadingMore(null);
        }
    }

    function loadMoreButton(
        collection: "academy" | "opportunities" | "play" | "general",
        loaded: number,
    ) {
        const total = totals[collection];
        if (mode !== "database" || total === undefined || loaded >= total) return null;
        return (
            <div className="flex flex-wrap items-center gap-3">
                <Button
                    variant="ghost"
                    disabled={loadingMore === collection}
                    onClick={() => void loadMore(collection)}
                >
                    {loadingMore === collection ? "جارٍ التحميل…" : "تحميل المزيد"}
                </Button>
                <span className="text-sm text-ink-soft">
                    محمّل {loaded} من إجمالي {total}
                </span>
            </div>
        );
    }

    /** Hard erasure for a deletion request (database mode only). */
    function purgeRecord(collection: "academy" | "opportunities" | "play" | "general", id: string) {
        update({
            ...state!,
            academy:
                collection === "academy"
                    ? state!.academy.filter((x) => x.id !== id)
                    : state!.academy,
            opportunities:
                collection === "opportunities"
                    ? state!.opportunities.filter((x) => x.id !== id)
                    : state!.opportunities,
            play: collection === "play" ? state!.play.filter((x) => x.id !== id) : state!.play,
            general:
                collection === "general"
                    ? state!.general.filter((x) => x.id !== id)
                    : state!.general,
        });
        void persist("DELETE", { collection, id, purge: true });
    }

    function purgeButton(
        collection: "academy" | "opportunities" | "play" | "general",
        id: string,
        name: string,
    ) {
        if (mode !== "database") return null;
        return (
            <ConfirmDeleteButton
                buttonLabel="محو نهائي"
                className={buttonClasses("ghost")}
                title={`محو «${name}» نهائيًا؟`}
                description={
                    <p>
                        ده محو فعلي من قاعدة البيانات لتنفيذ طلب حذف، مش إخفاء: السجل وبيانات
                        التواصل هيتمسحوا نهائيًا ومفيش أي تراجع أو استرجاع بعده. استخدمه بس لما صاحب
                        التسجيل يطلب حذف بياناته.
                    </p>
                }
                confirmLabel="أيوه، امحُ نهائيًا"
                onConfirm={() => purgeRecord(collection, id)}
            />
        );
    }

    function patchPlay(id: string, patch: Partial<PlayRegistration>, description: string) {
        const before = state!.play.find((p) => p.id === id);
        if (!before) return;
        if (patch.published === true && !canPublishPlay(before)) {
            setActionError("ده تسجيل قاصر وموافقة ولي الأمر غير مسجلة، فمش ممكن نشره.");
            return;
        }
        const remotePatch: Record<string, unknown> = {};
        if (patch.level !== undefined) remotePatch.level = patch.level;
        if (patch.noteHidden !== undefined) remotePatch.noteHidden = patch.noteHidden;
        if (patch.published !== undefined) remotePatch.published = patch.published;
        if (patch.ageYears !== undefined) remotePatch.ageYears = patch.ageYears;
        if (Object.keys(remotePatch).length > 0) {
            void persist("PATCH", { collection: "play", id, patch: remotePatch });
        }
        update({
            ...state!,
            play: state!.play.map((p) => (p.id === id ? { ...p, ...patch } : p)),
            editLog: [
                {
                    id: `log-${state!.editLog.length + 1}-${id}`,
                    playerId: id,
                    playerName: before.name,
                    description,
                    at: before.date,
                    undoSnapshot: before,
                },
                ...state!.editLog,
            ],
        });
    }

    const tabs: { id: Tab; label: string; count: number }[] = [
        { id: "academy", label: "طلبات الأكاديمية", count: totals.academy ?? state.academy.length },
        {
            id: "opportunities",
            label: "الفرص",
            count: totals.opportunities ?? state.opportunities.length,
        },
        { id: "play", label: "القصص وتسجيلات اللعب", count: totals.play ?? state.play.length },
    ];

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="التسجيلات"
                description="طلبات الأكاديمية والفرص وتسجيلات اللعب في مكان واحد. لا رقم موبايل ولا اسم كامل بيظهر علنًا أبدًا، والقاصر ما بيتنشرش من غير موافقة ولي أمره المسجلة."
                action={
                    <div className="flex flex-wrap gap-2">
                        <Button variant="ghost" onClick={() => void load()}>
                            تحديث
                        </Button>
                        <Link
                            href={routes.home}
                            className="inline-flex min-h-11 items-center rounded-chip border border-white/15 px-4 font-medium"
                        >
                            الرجوع للموقع
                        </Link>
                        <Link
                            href={routes.academy}
                            className="inline-flex min-h-11 items-center rounded-chip border border-white/15 px-4 font-medium"
                        >
                            استمارة التسجيل
                        </Link>
                    </div>
                }
            />

            {mode === "database" ? (
                <p
                    role="status"
                    className="rounded-card border border-emerald-400/40 bg-emerald-400/10 px-4 py-3 font-medium text-emerald-300"
                >
                    متصل بقاعدة البيانات: التسجيلات وحضور الأسبوع المعروضين من القاعدة، وأي تعديل
                    هنا بيتحفظ فيها وبيظهر من أي جهاز. التعديلات المعلقة وسجل التعديلات لسه محليين
                    على الجهاز ده.
                </p>
            ) : (
                <p
                    role="status"
                    className="rounded-card border border-amber/50 bg-amber/10 px-4 py-3 font-medium text-amber"
                >
                    وضع محلي: قاعدة البيانات غير مربوطة، فالمعروض بيانات هذا الجهاز فقط (سجلات
                    تجريبية موسومة بشارة «بيانات تجريبية» وأرقامها مخفية جزئيًا + طلبات استمارة
                    الموقع المحفوظة على الجهاز ده). طلبات الزوار من أجهزة تانية مش هتظهر هنا لحد ما
                    القاعدة تتربط.
                </p>
            )}
            {modeError ? (
                <p
                    role="alert"
                    className="rounded-card border border-status-live/40 bg-status-live/10 px-4 py-3 font-medium text-status-live"
                >
                    {modeError}
                </p>
            ) : null}
            {actionError ? (
                <p
                    role="alert"
                    className="rounded-card border border-status-live/40 bg-status-live/10 px-4 py-3 font-medium text-status-live"
                >
                    {actionError}
                </p>
            ) : null}

            {newRequestsCount(academy) > 0 ? (
                <p
                    role="status"
                    className="rounded-card border border-brand/50 bg-brand/10 px-4 py-3 font-medium text-brand"
                >
                    فيه {newRequestsCount(academy)} طلب أكاديمية جديد لسه ما اتواصلتش معاه.
                </p>
            ) : null}

            <div role="tablist" aria-label="تبويبات التسجيلات" className="flex flex-wrap gap-2">
                {tabs.map((t) => (
                    <button
                        key={t.id}
                        role="tab"
                        aria-selected={tab === t.id}
                        onClick={() => setTab(t.id)}
                        className={`min-h-11 rounded-chip px-4 font-bold transition-colors ${tab === t.id ? "bg-brand text-navy-900" : "border border-white/15 text-ink-soft hover:bg-white/10"}`}
                    >
                        {t.label} ({t.count})
                    </button>
                ))}
            </div>

            {tab === "academy" ? (
                <section aria-label="طلبات الأكاديمية" className="flex flex-col gap-4">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <Card variant="solid" className="p-4">
                            <h2 className="font-bold">الطلبات حسب المنطقة</h2>
                            <ul className="mt-2 flex flex-col gap-1 text-sm text-ink-soft">
                                {areas.map((a) => (
                                    <li key={a.label} className="flex justify-between">
                                        <span>{a.label || "غير محددة"}</span>
                                        <span className="font-bold text-ink">{a.count}</span>
                                    </li>
                                ))}
                            </ul>
                        </Card>
                        <Card variant="solid" className="p-4">
                            <h2 className="font-bold">حسب السن</h2>
                            <ul className="mt-2 flex flex-col gap-1 text-sm text-ink-soft">
                                {bands.map((a) => (
                                    <li key={a.label} className="flex justify-between">
                                        <span>{a.label}</span>
                                        <span className="font-bold text-ink">{a.count}</span>
                                    </li>
                                ))}
                            </ul>
                        </Card>
                        <Card variant="solid" className="p-4">
                            <h2 className="font-bold">حسب المستوى</h2>
                            <ul className="mt-2 flex flex-col gap-1 text-sm text-ink-soft">
                                {levels.map((a) => (
                                    <li key={a.label} className="flex justify-between">
                                        <span>{a.label || "غير محدد"}</span>
                                        <span className="font-bold text-ink">{a.count}</span>
                                    </li>
                                ))}
                            </ul>
                        </Card>
                    </div>

                    <div className="flex flex-wrap items-end gap-3">
                        <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm">
                            بحث فوري
                            <input
                                className={inputClasses}
                                value={query}
                                onChange={(e) => {
                                    setQuery(e.target.value);
                                    setPage(1);
                                }}
                                placeholder="اسم، منطقة، موبايل…"
                            />
                        </label>
                        <label className="flex flex-col gap-1 text-sm">
                            المنطقة
                            <select
                                className={inputClasses}
                                value={area}
                                onChange={(e) => {
                                    setArea(e.target.value);
                                    setPage(1);
                                }}
                            >
                                <option value="">الكل</option>
                                {areas.map((a) => (
                                    <option key={a.label} value={a.label}>
                                        {a.label} ({a.count})
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="flex flex-col gap-1 text-sm">
                            المستوى
                            <select
                                className={inputClasses}
                                value={level}
                                onChange={(e) => {
                                    setLevel(e.target.value);
                                    setPage(1);
                                }}
                            >
                                <option value="">الكل</option>
                                {levels.map((a) => (
                                    <option key={a.label} value={a.label}>
                                        {a.label}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="flex flex-col gap-1 text-sm">
                            النوع
                            <select
                                className={inputClasses}
                                value={gender}
                                onChange={(e) => {
                                    setGender(e.target.value as typeof gender);
                                    setPage(1);
                                }}
                            >
                                <option value="">الكل</option>
                                <option value="male">رجال / أولاد</option>
                                <option value="female">سيدات / بنات</option>
                            </select>
                        </label>
                        <label className="flex flex-col gap-1 text-sm">
                            السن
                            <select
                                className={inputClasses}
                                value={ageBandFilter}
                                onChange={(e) => {
                                    setAgeBandFilter(e.target.value);
                                    setPage(1);
                                }}
                            >
                                <option value="">الكل</option>
                                {AGE_BANDS.map((b) => (
                                    <option key={b} value={b}>
                                        {b}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <Button variant="ghost" onClick={() => setSortNewest(!sortNewest)}>
                            {sortNewest ? "الأحدث أولًا" : "الأقدم أولًا"}
                        </Button>
                        <Button
                            variant="ghost"
                            onClick={() =>
                                downloadCsv("academy-requests.csv", academyToCsv(filtered))
                            }
                        >
                            تنزيل CSV
                        </Button>
                    </div>

                    <p className="text-sm text-ink-soft">
                        ظاهر {filtered.length} من المحمّل {academy.length}
                        {totals.academy !== undefined && totals.academy > academy.length
                            ? ` (الإجمالي في قاعدة البيانات ${totals.academy} — البحث والفلاتر على المحمّل فقط، حمّل المزيد للبحث في الكل)`
                            : " طلب"}
                    </p>

                    <ul className="grid gap-4 lg:grid-cols-2">
                        {pageItems.map((r) => (
                            <li key={r.id}>
                                <Card variant="solid" className="flex h-full flex-col gap-3 p-5">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h3 className="break-words text-lg font-bold">{r.name}</h3>
                                        <Badge
                                            tone={
                                                r.status === "new"
                                                    ? "brand"
                                                    : r.status === "contacted"
                                                      ? "ok"
                                                      : "muted"
                                            }
                                        >
                                            {r.status === "new"
                                                ? "جديد"
                                                : r.status === "contacted"
                                                  ? "تم التواصل"
                                                  : "مرفوض"}
                                        </Badge>
                                        {duplicates.has(r.id) ? (
                                            <Badge tone="warn">اسم مكرر</Badge>
                                        ) : null}
                                        {minorNeedsConsent(r) ? (
                                            <Badge tone="warn">
                                                قاصر — موافقة ولي الأمر غير مؤكدة
                                            </Badge>
                                        ) : null}
                                        {r.fromPublicForm ? <Badge>من استمارة الموقع</Badge> : null}
                                        <DemoBadge id={r.id} />
                                    </div>
                                    <div className="grid gap-1 sm:grid-cols-2">
                                        <Field label="السن" value={r.age || undefined} />
                                        <Field label="المنطقة" value={r.area} />
                                        <Field label="المجموعة" value={r.group} />
                                        <Field label="الموبايل" value={displayPhone(r)} />
                                        <Field label="الجدول" value={r.schedule} />
                                        <Field label="النوع" value={r.kind} />
                                        <Field label="المستوى" value={r.level} />
                                        <Field label="اللغة" value={r.language} />
                                        <Field label="الإيميل" value={displayEmail(r)} />
                                        <Field label="تاريخ الطلب" value={r.requestedAt} />
                                        <Field
                                            label="الاسم العلني المسموح"
                                            value={publicDisplayName(r.name)}
                                        />
                                    </div>
                                    {r.notes ? (
                                        <p className="break-words text-sm text-ink-soft">
                                            ملاحظات: {r.notes}
                                        </p>
                                    ) : null}
                                    <div className="mt-auto flex flex-wrap gap-2">
                                        <Button onClick={() => setAcademyStatus(r.id, "contacted")}>
                                            اتواصلت
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            onClick={() => setAcademyStatus(r.id, "rejected")}
                                        >
                                            ارفض
                                        </Button>
                                        <ConfirmDeleteButton
                                            buttonLabel="حذف"
                                            className={buttonClasses("ghost")}
                                            title={`حذف طلب «${r.name}»؟`}
                                            description={
                                                <p>
                                                    الطلب هيتشال من التسجيلات
                                                    {mode === "database"
                                                        ? " في قاعدة البيانات (حذف ناعم، ويتمحى نهائيًا بعد مدة الاحتفاظ)"
                                                        : " على الجهاز ده"}{" "}
                                                    ومفيش تراجع من الواجهة.
                                                </p>
                                            }
                                            onConfirm={() => deleteRecord("academy", r.id)}
                                        />
                                        {purgeButton("academy", r.id, r.name)}
                                        {r.phone && !isDemoRecord(r.id) ? (
                                            <a
                                                className="inline-flex min-h-11 items-center rounded-chip border border-white/15 px-4 font-medium"
                                                href={`https://wa.me/2${r.phone.replace(/\D/g, "")}`}
                                                target="_blank"
                                                rel="noreferrer"
                                            >
                                                واتساب
                                            </a>
                                        ) : null}
                                    </div>
                                </Card>
                            </li>
                        ))}
                    </ul>
                    {filtered.length === 0 ? (
                        <p className="text-ink-soft">مفيش طلبات مطابقة للفلاتر دي.</p>
                    ) : null}
                    {loadMoreButton("academy", academy.length)}
                    {pageCount > 1 ? (
                        <div className="flex items-center gap-3">
                            <Button
                                variant="ghost"
                                disabled={page <= 1}
                                onClick={() => setPage(page - 1)}
                            >
                                السابق
                            </Button>
                            <span className="text-sm text-ink-soft">
                                صفحة {page} من {pageCount}
                            </span>
                            <Button
                                variant="ghost"
                                disabled={page >= pageCount}
                                onClick={() => setPage(page + 1)}
                            >
                                التالي
                            </Button>
                        </div>
                    ) : null}
                </section>
            ) : null}

            {tab === "opportunities" ? (
                <section aria-label="الفرص" className="flex flex-col gap-4">
                    <p className="text-ink-soft">
                        فرص مقدمة من الجمهور، ما بتتنشرش غير بعد المراجعة والموافقة. الموافقة هنا
                        بتنشر الفرصة فورًا على صفحة الفرص العامة (من غير رقم الموبايل أو البريد)،
                        والرفض أو الحذف بيخفيها.
                    </p>
                    <ul className="grid gap-4 lg:grid-cols-2">
                        {state.opportunities.map((o) => (
                            <li key={o.id}>
                                <Card variant="solid" className="flex h-full flex-col gap-3 p-5">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h3 className="break-words text-lg font-bold">{o.title}</h3>
                                        <Badge
                                            tone={
                                                o.status === "pending"
                                                    ? "warn"
                                                    : o.status === "approved"
                                                      ? "ok"
                                                      : "muted"
                                            }
                                        >
                                            {o.status === "pending"
                                                ? "مستنية مراجعة"
                                                : o.status === "approved"
                                                  ? "منشورة"
                                                  : "مرفوضة"}
                                        </Badge>
                                        <DemoBadge id={o.id} />
                                    </div>
                                    <div className="grid gap-1 sm:grid-cols-2">
                                        <Field label="النوع" value={o.kind} />
                                        <Field label="المحافظة" value={o.governorate} />
                                        <Field label="جهة التواصل" value={o.contactName} />
                                        <Field label="الموبايل" value={displayPhone(o)} />
                                        <Field label="الإيميل" value={displayEmail(o)} />
                                        <Field label="تاريخ التقديم" value={o.submittedAt} />
                                    </div>
                                    <p className="break-words text-sm text-ink-soft">
                                        {o.description}
                                    </p>
                                    {containsContactDetails(`${o.title} ${o.description}`) ? (
                                        <p
                                            role="status"
                                            className="rounded-card border border-amber/50 bg-amber/10 px-3 py-2 text-sm font-medium text-amber"
                                        >
                                            تنبيه: الوصف فيه رقم موبايل أو بريد. عند الموافقة هيتشال
                                            تلقائيًا من العرض العام، ورقم التواصل الرسمي مش بيتنشر
                                            أبدًا.
                                        </p>
                                    ) : null}
                                    <div className="mt-auto flex flex-wrap gap-2">
                                        <Button
                                            onClick={() => setOpportunityStatus(o.id, "approved")}
                                        >
                                            وافق
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            onClick={() => setOpportunityStatus(o.id, "rejected")}
                                        >
                                            ارفض
                                        </Button>
                                        <ConfirmDeleteButton
                                            buttonLabel="حذف"
                                            className={buttonClasses("ghost")}
                                            title={`حذف فرصة «${o.title}»؟`}
                                            description={
                                                <p>
                                                    الفرصة هتتشال من التسجيلات
                                                    {mode === "database"
                                                        ? " في قاعدة البيانات (حذف ناعم، ويتمحى نهائيًا بعد مدة الاحتفاظ)"
                                                        : " على الجهاز ده"}{" "}
                                                    ومفيش تراجع من الواجهة.
                                                </p>
                                            }
                                            onConfirm={() => deleteRecord("opportunities", o.id)}
                                        />
                                        {purgeButton("opportunities", o.id, o.title)}
                                    </div>
                                </Card>
                            </li>
                        ))}
                    </ul>
                    {state.opportunities.length === 0 ? (
                        <p className="text-ink-soft">مفيش فرص مقدمة لسه.</p>
                    ) : null}
                    {loadMoreButton("opportunities", state.opportunities.length)}
                </section>
            ) : null}

            {tab === "play" ? (
                <section aria-label="القصص وتسجيلات اللعب" className="flex flex-col gap-6">
                    <div>
                        <h2 className="text-xl font-bold">حضور الأسبوع</h2>
                        {state.attendance.length === 0 ? (
                            <p className="mt-2 text-sm text-ink-soft">
                                لا توجد سجلات حضور أسبوعي بعد. أضف أول سجل من النموذج تحت وهيتحفظ في
                                قاعدة البيانات.
                            </p>
                        ) : null}
                        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                            {state.attendance.map((a) => (
                                <li key={a.id}>
                                    <Card variant="solid" className="p-4">
                                        <p className="flex flex-wrap items-center gap-2 font-bold">
                                            {a.place}
                                            <DemoBadge id={a.id} />
                                        </p>
                                        <p className="mt-1 text-sm text-ink-soft">
                                            {a.day} — {a.date}
                                        </p>
                                        <p className="mt-2 text-sm">
                                            <span className="text-emerald-300">
                                                جاي: {a.coming}
                                            </span>{" "}
                                            ·{" "}
                                            <span className="text-ink-soft">
                                                مش جاي: {a.notComing}
                                            </span>
                                        </p>
                                        <div className="mt-3">
                                            <ConfirmDeleteButton
                                                buttonLabel="حذف سجل الحضور"
                                                className={buttonClasses("ghost")}
                                                title={`حذف حضور «${a.place}»؟`}
                                                description={
                                                    <p>
                                                        سجل الحضور ده هيتشال
                                                        {mode === "database"
                                                            ? " من قاعدة البيانات"
                                                            : " من الجهاز ده"}{" "}
                                                        ومفيش تراجع من الواجهة.
                                                    </p>
                                                }
                                                onConfirm={() => {
                                                    const nextAttendance = state.attendance.filter(
                                                        (x) => x.id !== a.id,
                                                    );
                                                    update({
                                                        ...state,
                                                        attendance: nextAttendance,
                                                    });
                                                    if (mode === "database") {
                                                        saveAdminContent(
                                                            "attendance",
                                                            nextAttendance,
                                                        ).then((result) => {
                                                            if (!result.ok)
                                                                setActionError(
                                                                    result.error ??
                                                                        "تعذّر حذف الحضور.",
                                                                );
                                                        });
                                                    }
                                                }}
                                            />
                                        </div>
                                    </Card>
                                </li>
                            ))}
                        </ul>
                        <form
                            className="mt-4 grid gap-3 rounded-card border border-white/10 p-4 sm:grid-cols-3"
                            onSubmit={(event) => {
                                event.preventDefault();
                                const form = new FormData(event.currentTarget);
                                const entry = {
                                    id: `att-${Date.now().toString(36)}`,
                                    place: String(form.get("place") ?? "").trim(),
                                    day: String(form.get("day") ?? "").trim(),
                                    date: String(form.get("date") ?? "").trim(),
                                    coming: Number(form.get("coming") ?? 0) || 0,
                                    notComing: Number(form.get("notComing") ?? 0) || 0,
                                };
                                if (!entry.place) return;
                                const nextAttendance = [...state.attendance, entry];
                                update({ ...state, attendance: nextAttendance });
                                if (mode === "database") {
                                    saveAdminContent("attendance", nextAttendance).then(
                                        (result) => {
                                            if (!result.ok)
                                                setActionError(result.error ?? "تعذّر حفظ الحضور.");
                                        },
                                    );
                                }
                                event.currentTarget.reset();
                            }}
                        >
                            <input
                                name="place"
                                required
                                placeholder="المكان"
                                className={inputClasses}
                            />
                            <input name="day" placeholder="اليوم" className={inputClasses} />
                            <input name="date" placeholder="التاريخ" className={inputClasses} />
                            <input
                                name="coming"
                                type="number"
                                min="0"
                                defaultValue="0"
                                aria-label="جاي"
                                className={inputClasses}
                            />
                            <input
                                name="notComing"
                                type="number"
                                min="0"
                                defaultValue="0"
                                aria-label="مش جاي"
                                className={inputClasses}
                            />
                            <button
                                type="submit"
                                className="min-h-11 rounded-chip bg-brand px-4 font-bold text-navy-900"
                            >
                                إضافة حضور
                            </button>
                        </form>
                    </div>

                    {legacyCount > 0 ? (
                        <p
                            role="status"
                            className="rounded-card border border-amber/50 bg-amber/10 px-4 py-3 font-medium text-amber"
                        >
                            تنبيه: {legacyCount} سجل قديم من {state.play.length} ناقص حقول جديدة.
                        </p>
                    ) : null}

                    <div>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <h2 className="text-xl font-bold">
                                تسجيلات اللاعبين ({state.play.length})
                            </h2>
                            <Button
                                variant="ghost"
                                onClick={() =>
                                    downloadCsv("play-registrations.csv", playToCsv(state.play))
                                }
                            >
                                تنزيل CSV
                            </Button>
                        </div>
                        <ul className="mt-3 grid gap-4 lg:grid-cols-2">
                            {state.play.map((p) => (
                                <li key={p.id}>
                                    <Card
                                        variant="solid"
                                        className="flex h-full flex-col gap-3 p-5"
                                    >
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h3 className="break-words text-lg font-bold">
                                                {p.name}
                                            </h3>
                                            <Badge tone={p.published ? "ok" : "muted"}>
                                                {p.published ? "منشور" : "غير منشور"}
                                            </Badge>
                                            <DemoBadge id={p.id} />
                                            {p.missingFields.length > 0 ? (
                                                <Badge tone="warn">
                                                    ناقص: {p.missingFields.join("، ")}
                                                </Badge>
                                            ) : null}
                                        </div>
                                        <div className="grid gap-1 sm:grid-cols-2">
                                            <Field label="التاريخ" value={p.date} />
                                            <Field label="المكان" value={p.place} />
                                            <Field label="الموبايل" value={displayPhone(p)} />
                                            <Field label="الفئة العمرية" value={p.ageCategory} />
                                            <Field
                                                label="السن الدقيق"
                                                value={
                                                    p.ageYears ? `${p.ageYears} سنة` : "غير مسجل"
                                                }
                                            />
                                            {playAgeState(p) !== "adult" && !p.guardianConsent ? (
                                                <p className="text-sm font-medium text-amber">
                                                    {playAgeState(p) === "minor"
                                                        ? "قاصر — النشر ممنوع من غير موافقة ولي أمر مسجلة."
                                                        : "العمر غير مؤكد — النشر ممنوع لحد ما يتسجل السن الدقيق أو موافقة ولي الأمر."}
                                                </p>
                                            ) : null}
                                            <Field label="المستوى" value={p.level} />
                                            <Field
                                                label="الصورة"
                                                value={p.hasPhoto ? "موجودة" : "لا توجد"}
                                            />
                                            <Field
                                                label="الطول"
                                                value={p.heightCm ? `${p.heightCm} سم` : undefined}
                                            />
                                            <Field
                                                label="الوزن"
                                                value={p.weightKg ? `${p.weightKg} كجم` : undefined}
                                            />
                                            <Field label="الأماكن" value={p.places.join("، ")} />
                                            <Field
                                                label="الاسم العلني المسموح"
                                                value={publicDisplayName(p.name)}
                                            />
                                        </div>
                                        {p.note && !p.noteHidden ? (
                                            <p className="break-words text-sm text-ink-soft">
                                                ملاحظة: {p.note}
                                            </p>
                                        ) : null}
                                        <div className="mt-auto flex flex-wrap gap-2">
                                            <Button
                                                variant="ghost"
                                                onClick={() =>
                                                    patchPlay(
                                                        p.id,
                                                        {
                                                            level:
                                                                p.level === "متقدم"
                                                                    ? "متوسط"
                                                                    : "متقدم",
                                                        },
                                                        "تعديل المستوى",
                                                    )
                                                }
                                            >
                                                تعديل المستوى
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                onClick={() =>
                                                    patchPlay(
                                                        p.id,
                                                        { noteHidden: !p.noteHidden },
                                                        p.noteHidden
                                                            ? "إظهار الملاحظة"
                                                            : "إخفاء الملاحظة",
                                                    )
                                                }
                                            >
                                                {p.noteHidden ? "إظهار الملاحظة" : "إخفاء الملاحظة"}
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                onClick={() =>
                                                    patchPlay(
                                                        p.id,
                                                        { published: !p.published },
                                                        p.published
                                                            ? "سحب من الموقع"
                                                            : "نشر على الموقع",
                                                    )
                                                }
                                            >
                                                {p.published ? "سحب من الموقع" : "نشر"}
                                            </Button>
                                            {mode === "database" ? (
                                                <form
                                                    className="flex items-center gap-2"
                                                    onSubmit={(event) => {
                                                        event.preventDefault();
                                                        const value = Number(
                                                            new FormData(event.currentTarget).get(
                                                                "ageYears",
                                                            ),
                                                        );
                                                        if (
                                                            Number.isInteger(value) &&
                                                            value >= 4 &&
                                                            value <= 90
                                                        ) {
                                                            patchPlay(
                                                                p.id,
                                                                { ageYears: value },
                                                                "تسجيل السن الدقيق",
                                                            );
                                                        }
                                                    }}
                                                >
                                                    <input
                                                        name="ageYears"
                                                        type="number"
                                                        min="4"
                                                        max="90"
                                                        placeholder="السن الدقيق"
                                                        aria-label={`السن الدقيق لـ ${p.name}`}
                                                        className={`${inputClasses} w-28`}
                                                    />
                                                    <Button variant="ghost" type="submit">
                                                        حفظ السن
                                                    </Button>
                                                </form>
                                            ) : null}
                                            {purgeButton("play", p.id, p.name)}
                                            <ConfirmDeleteButton
                                                buttonLabel="حذف"
                                                className={buttonClasses("ghost")}
                                                title={`حذف تسجيل «${p.name}»؟`}
                                                description={
                                                    <p>
                                                        تسجيل اللعب ده ({p.date}
                                                        {p.place ? ` — ${p.place}` : ""}) هيتشال من
                                                        قائمة تسجيلات اللاعبين
                                                        {mode === "database"
                                                            ? " في قاعدة البيانات (حذف ناعم: السجل بيختفي من الداش بورد وبيفضل محفوظ للمراجعة)"
                                                            : " على الجهاز ده نهائيًا"}
                                                        ، ومفيش تراجع من الواجهة بعدها.
                                                    </p>
                                                }
                                                onConfirm={() => {
                                                    update({
                                                        ...state,
                                                        play: state.play.filter(
                                                            (x) => x.id !== p.id,
                                                        ),
                                                    });
                                                    void persist("DELETE", {
                                                        collection: "play",
                                                        id: p.id,
                                                    });
                                                }}
                                            />
                                        </div>
                                    </Card>
                                </li>
                            ))}
                        </ul>
                        <div className="mt-3">{loadMoreButton("play", state.play.length)}</div>
                    </div>

                    <div>
                        <h2 className="text-xl font-bold">
                            تعديلات مستنية موافقة ({state.pendingEdits.length})
                        </h2>
                        <p className="mt-1 text-sm text-ink-soft">
                            مفيش تغيير بيتنفذ قبل الموافقة.
                        </p>
                        <ul className="mt-3 flex flex-col gap-3">
                            {state.pendingEdits.map((e) => (
                                <li key={e.id}>
                                    <Card
                                        variant="solid"
                                        className="flex flex-wrap items-center justify-between gap-3 p-4"
                                    >
                                        <p className="break-words text-sm">
                                            <span className="font-bold">{e.playerName}</span>{" "}
                                            <DemoBadge id={e.id} /> — {e.field}: من «{e.oldValue}»
                                            إلى «{e.newValue}»{" "}
                                            <span className="text-ink-soft">({e.submittedAt})</span>
                                        </p>
                                        <span className="flex gap-2">
                                            <Button
                                                onClick={() => {
                                                    const before = state.play.find(
                                                        (p) => p.id === e.playerId,
                                                    );
                                                    if (e.field === "المستوى")
                                                        void persist("PATCH", {
                                                            collection: "play",
                                                            id: e.playerId,
                                                            patch: { level: e.newValue },
                                                        });
                                                    update({
                                                        ...state,
                                                        play: state.play.map((p) =>
                                                            p.id === e.playerId &&
                                                            e.field === "المستوى"
                                                                ? { ...p, level: e.newValue }
                                                                : p,
                                                        ),
                                                        pendingEdits: state.pendingEdits.filter(
                                                            (x) => x.id !== e.id,
                                                        ),
                                                        editLog: before
                                                            ? [
                                                                  {
                                                                      id: `log-${state.editLog.length + 1}-${e.playerId}`,
                                                                      playerId: e.playerId,
                                                                      playerName: e.playerName,
                                                                      description: `قبول تعديل ${e.field} إلى ${e.newValue}`,
                                                                      at: before.date,
                                                                      undoSnapshot: before,
                                                                  },
                                                                  ...state.editLog,
                                                              ]
                                                            : state.editLog,
                                                    });
                                                }}
                                            >
                                                قبول
                                            </Button>
                                            <ConfirmDeleteButton
                                                buttonLabel="رفض"
                                                className={buttonClasses("ghost")}
                                                title={`رفض تعديل «${e.playerName}»؟`}
                                                description={
                                                    <p>
                                                        التعديل المعلّق ({e.field}: من «{e.oldValue}
                                                        » إلى «{e.newValue}») هيتشال ومش هيتطبق على
                                                        تسجيل اللاعب، وبيانات اللاعب الحالية مش
                                                        هتتغير. الرفض بيتحفظ فورًا على الجهاز ده
                                                        ومفيش تراجع بعده.
                                                    </p>
                                                }
                                                confirmLabel="أيوه، ارفض"
                                                onConfirm={() =>
                                                    update({
                                                        ...state,
                                                        pendingEdits: state.pendingEdits.filter(
                                                            (x) => x.id !== e.id,
                                                        ),
                                                    })
                                                }
                                            />
                                        </span>
                                    </Card>
                                </li>
                            ))}
                        </ul>
                        {state.pendingEdits.length === 0 ? (
                            <p className="mt-2 text-ink-soft">مفيش تعديلات مستنية.</p>
                        ) : null}
                    </div>

                    <div>
                        <h2 className="text-xl font-bold">سجل التعديلات</h2>
                        <ul className="mt-3 flex flex-col gap-3">
                            {state.editLog.map((log) => (
                                <li key={log.id}>
                                    <Card
                                        variant="solid"
                                        className="flex flex-wrap items-center justify-between gap-3 p-4"
                                    >
                                        <p className="break-words text-sm">
                                            <span className="font-bold">{log.playerName}</span> —{" "}
                                            {log.description}{" "}
                                            <span className="text-ink-soft">({log.at})</span>
                                        </p>
                                        {log.undoSnapshot ? (
                                            <Button
                                                variant="ghost"
                                                onClick={() => {
                                                    const snap = log.undoSnapshot!;
                                                    void persist("PATCH", {
                                                        collection: "play",
                                                        id: log.playerId,
                                                        patch: {
                                                            level: snap.level,
                                                            noteHidden: snap.noteHidden,
                                                            published: snap.published,
                                                        },
                                                    });
                                                    update({
                                                        ...state,
                                                        play: state.play.map((p) =>
                                                            p.id === log.playerId ? snap : p,
                                                        ),
                                                        editLog: state.editLog.filter(
                                                            (x) => x.id !== log.id,
                                                        ),
                                                    });
                                                }}
                                            >
                                                تراجع
                                            </Button>
                                        ) : null}
                                    </Card>
                                </li>
                            ))}
                        </ul>
                        {state.editLog.length === 0 ? (
                            <p className="mt-2 text-ink-soft">لسه مفيش تعديلات مسجلة.</p>
                        ) : null}
                    </div>
                </section>
            ) : null}

            <section aria-label="جدول التسجيلات العام" className="flex flex-col gap-3">
                <h2 className="text-xl font-bold">
                    جدول التسجيلات العام ({totals.general ?? state.general.length})
                </h2>
                <div className="overflow-x-auto rounded-card border border-white/10">
                    <table className="w-full min-w-[48rem] text-right text-sm">
                        <thead className="bg-white/5 text-ink-soft">
                            <tr>
                                {[
                                    "التاريخ",
                                    "الاسم",
                                    "النوع",
                                    "المحافظة",
                                    "التواصل",
                                    "البريد",
                                    "النبذة",
                                    "الحالة",
                                    "حذف",
                                ].map((h) => (
                                    <th key={h} className="px-4 py-3 font-medium">
                                        {h}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {state.general.map((g) => (
                                <tr key={g.id} className="border-t border-white/10">
                                    <td className="px-4 py-3">{g.date}</td>
                                    <td className="min-w-44 break-words px-4 py-3 align-top font-medium">
                                        {g.name} <DemoBadge id={g.id} />
                                    </td>
                                    <td className="px-4 py-3">{g.kind}</td>
                                    <td className="px-4 py-3">{g.governorate}</td>
                                    <td className="px-4 py-3" dir="ltr">
                                        {isDemoRecord(g.id) ? maskPhone(g.contact) : g.contact}
                                    </td>
                                    <td className="break-words px-4 py-3" dir="ltr">
                                        {displayEmail(g)}
                                    </td>
                                    <td className="min-w-56 break-words px-4 py-3 align-top text-ink-soft">
                                        {g.bio}
                                    </td>
                                    <td className="px-4 py-3">
                                        <select
                                            aria-label={`حالة تسجيل ${g.name}`}
                                            className={inputClasses}
                                            value={g.status ?? "pending"}
                                            onChange={(e) =>
                                                setGeneralStatus(
                                                    g.id,
                                                    e.target.value as GeneralStatus,
                                                )
                                            }
                                        >
                                            <option value="pending">مستني مراجعة</option>
                                            <option value="contacted">تم التواصل</option>
                                            <option value="approved">مقبول</option>
                                            <option value="rejected">مرفوض</option>
                                        </select>
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex flex-wrap gap-2">
                                            <ConfirmDeleteButton
                                                buttonLabel="حذف"
                                                className={buttonClasses("ghost")}
                                                title={`حذف تسجيل «${g.name}»؟`}
                                                description={
                                                    <p>
                                                        التسجيل هيتشال من جدول التسجيلات العام
                                                        {mode === "database"
                                                            ? " في قاعدة البيانات (حذف ناعم، ويتمحى نهائيًا بعد مدة الاحتفاظ)"
                                                            : " على الجهاز ده"}{" "}
                                                        ومفيش تراجع من الواجهة.
                                                    </p>
                                                }
                                                onConfirm={() => deleteRecord("general", g.id)}
                                            />
                                            {purgeButton("general", g.id, g.name)}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {state.general.length === 0 ? (
                    <p className="text-ink-soft">مفيش تسجيلات عامة لسه (دليل/ملاعب وأكاديميات).</p>
                ) : null}
                {loadMoreButton("general", state.general.length)}
            </section>
        </div>
    );
}
