"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
    efficiencyPerGame,
    readStatsPages,
    seedStatsPages,
    saveStatsPages,
    validateStatsPage,
    validateStatsPages,
    type StatPlayer,
    type StatsPage,
} from "@/lib/stats-pages";
import { parseBoxScoreText } from "@/lib/boxscore-ocr";
import { fetchAdminContent, saveAdminContent } from "./content-client";
import { ConfirmDeleteButton, Field, PageHeader, inputClasses } from "./ui";

// Statistics pages manager. Saved to Neon (stats_pages tables) and
// published to all visitors; localStorage is only the honest fallback
// when the database/tables are unavailable (stated in the UI).
const uid = () => Math.random().toString(36).slice(2, 9);
const emptyPlayer = (): StatPlayer => ({
    id: uid(),
    name: "لاعب جديد",
    jersey: "",
    played: 0,
    minutes: "0:00",
    points: 0,
    rebounds: 0,
    assists: 0,
    steals: 0,
    blocks: 0,
    shooting: "0/0",
    efficiency: 0,
});

const NUM_FIELDS: [keyof StatPlayer, string][] = [
    ["played", "مباريات"],
    ["points", "نقاط"],
    ["rebounds", "ريباوند"],
    ["assists", "أسيست"],
    ["steals", "ستيل"],
    ["blocks", "بلوك"],
    ["efficiency", "الكفاءة EF"],
];

export function AdminStats() {
    const [pages, setPages] = useState<StatsPage[]>(() =>
        typeof window === "undefined" ? [] : readStatsPages(),
    );
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);
    const [draft, setDraft] = useState<StatsPage | null>(null);
    const [ocrBusy, setOcrBusy] = useState(false);
    const [ocrMsg, setOcrMsg] = useState<string | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const [dbMode, setDbMode] = useState<boolean | null>(null);
    const [dirty, setDirty] = useState(false);

    useEffect(() => {
        let cancelled = false;
        fetchAdminContent("stats").then((content) => {
            if (cancelled) return;
            if (content?.configured && content.statsPages !== null) {
                setDbMode(true);
                setPages(content.statsPages);
                // Surface pre-existing invalid data immediately instead
                // of only when the next save is refused.
                setError(validateStatsPages(content.statsPages));
            } else {
                setDbMode(false);
            }
        });
        return () => {
            cancelled = true;
        };
    }, []);

    async function onSheet(file: File) {
        setOcrBusy(true);
        setOcrMsg("جارٍ قراءة الورقة... ممكن تاخد دقيقة");
        let stage = "تحميل محرك القراءة";
        let url: string | null = null;
        try {
            url = URL.createObjectURL(file);
            const img = new Image();
            img.src = url;
            await img.decode();
            const scale = Math.min(3, 3200 / img.naturalWidth);
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(img.naturalWidth * scale);
            canvas.height = Math.round(img.naturalHeight * scale);
            const ctx = canvas.getContext("2d")!;
            ctx.filter = "grayscale(1) contrast(1.2)";
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const Tesseract = (await import("tesseract.js")).default;
            // Self-hosted engine files (public/tesseract): the default CDN
            // load is blocked by this site's CSP (script/connect 'self').
            const worker = await Tesseract.createWorker("eng", undefined, {
                workerPath: "/tesseract/worker.min.js",
                corePath: "/tesseract",
                langPath: "/tesseract",
            });
            stage = "قراءة الصورة";
            await worker.setParameters({ tessedit_pageseg_mode: "6" as never });
            const { data } = await worker.recognize(canvas);
            await worker.terminate();
            stage = "تحليل النص المستخرج";
            const parsed = parseBoxScoreText(data.text);
            if (!parsed)
                setOcrMsg(
                    "اتقرأت الصورة بس ما قدرتش أطلع منها فرق ولاعبين، جرّب صورة أوضح ومستقيمة لورقة إحصائيات رسمية.",
                );
            else {
                setDraft(parsed);
                setOcrMsg(
                    `اتقرأ ${parsed.teams.length} فريق و${parsed.teams.reduce((n, t) => n + t.players.length, 0)} لاعب. راجع وعدّل تحت، ومفيش حفظ غير لما تدوس تأكيد الإضافة.`,
                );
            }
        } catch (err) {
            console.error(`OCR failed at stage: ${stage}`, err);
            setOcrMsg(`حصل خطأ في مرحلة «${stage}». جرّب تاني، ولو اتكرر بلّغ بالمرحلة دي.`);
        } finally {
            if (url) URL.revokeObjectURL(url);
            setOcrBusy(false);
        }
    }
    function patchDraftPlayer(teamId: string, playerId: string, patch: Partial<StatPlayer>) {
        setDraft((d) =>
            d
                ? {
                      ...d,
                      teams: d.teams.map((t) =>
                          t.id === teamId
                              ? {
                                    ...t,
                                    players: t.players.map((p) =>
                                        p.id === playerId ? { ...p, ...patch } : p,
                                    ),
                                }
                              : t,
                      ),
                  }
                : d,
        );
    }
    const page = pages.find((p) => p.id === selectedId) ?? pages[0];

    function update(next: StatsPage[]) {
        setPages(next);
        // The draft stays on screen so typing is never fought, but an
        // invalid draft is NEVER persisted — not to Neon, not to
        // localStorage — and the «غير محفوظ» status below says so next
        // to the fields. Before this, a refused save left the preview
        // showing values the public page did not have.
        const problem = validateStatsPages(next);
        setError(problem);
        if (problem) {
            setSaved(false);
            setDirty(true);
            return;
        }
        if (dbMode) {
            setSaved(false);
            setDirty(true);
        } else {
            saveStatsPages(next);
            setSaved(true);
            setDirty(false);
        }
    }

    // Debounced database save: fields update on every keystroke, the
    // write follows once typing pauses.
    useEffect(() => {
        if (!dbMode || !dirty) return;
        // Invalid draft: do not even attempt the save; the error and
        // «غير محفوظ» status already explain what to fix.
        if (validateStatsPages(pages)) return;
        const timer = window.setTimeout(() => {
            saveAdminContent("stats", pages).then((result) => {
                if (result.ok) {
                    setSaved(true);
                    setDirty(false);
                    setError(null);
                } else {
                    setError(result.error ?? "تعذّر الحفظ في قاعدة البيانات.");
                }
            });
        }, 800);
        return () => window.clearTimeout(timer);
    }, [dbMode, dirty, pages]);
    function patchPage(patch: Partial<StatsPage>) {
        if (!page) return;
        const nextPage = { ...page, ...patch };
        // update() validates the whole set and owns the error state.
        update(pages.map((p) => (p.id === page.id ? nextPage : p)));
    }
    function patchTeam(teamId: string, patch: Partial<StatsPage["teams"][number]>) {
        patchPage({ teams: page.teams.map((t) => (t.id === teamId ? { ...t, ...patch } : t)) });
    }
    function patchPlayer(teamId: string, playerId: string, patch: Partial<StatPlayer>) {
        const team = page.teams.find((t) => t.id === teamId);
        if (team)
            patchTeam(teamId, {
                players: team.players.map((p) => (p.id === playerId ? { ...p, ...patch } : p)),
            });
    }

    if (!page) {
        // Genuinely empty (all pages deleted, or DB not seeded yet).
        // Nothing auto-resurrects: re-adding the previously published
        // U14 page is an explicit admin action below.
        return (
            <div className="flex flex-col gap-6">
                <PageHeader
                    title="الإحصائيات"
                    description="مفيش صفحات إحصائيات منشورة حاليًا. الحذف هنا نهائي ومش بيرجع لوحده للزوار."
                />
                <div className="flex flex-wrap gap-3">
                    <button
                        type="button"
                        className="min-h-11 rounded-chip bg-brand px-4 font-bold text-navy-900"
                        onClick={() => {
                            const np: StatsPage = {
                                id: uid(),
                                slug: `stats-${uid()}`,
                                title: "صفحة إحصائيات جديدة",
                                competition: "",
                                season: "",
                                source: "",
                                updatedAt: "",
                                teams: [{ id: uid(), name: "فريق جديد", players: [] }],
                            };
                            update([np]);
                            setSelectedId(np.id);
                        }}
                    >
                        + صفحة إحصائيات جديدة
                    </button>
                    <button
                        type="button"
                        className="min-h-11 rounded-chip bg-white/10 px-4 font-bold text-ink"
                        onClick={() => {
                            const seed = seedStatsPages();
                            update(seed);
                            setSelectedId(seed[0]?.id ?? null);
                        }}
                    >
                        استيراد صفحة تحت 14 المنشورة سابقًا ونشرها من جديد
                    </button>
                </div>
            </div>
        );
    }

    const text = (label: string, value: string, onChange: (v: string) => void) => (
        <Field label={label}>
            <input
                className={inputClasses}
                value={value}
                onChange={(e) => onChange(e.target.value)}
            />
        </Field>
    );

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="الإحصائيات"
                description="أضف وعدّل صفحات إحصائيات اللاعبين وفرقها وأرقامهم، والترتيب بالكفاءة لكل مباراة وقسم أقل من 5 مباريات بيتحسبوا تلقائيًا. الحفظ في قاعدة البيانات وبيظهر لكل الزوار فورًا. من غير صور لاعبين."
                action={
                    <button
                        type="button"
                        className="min-h-11 rounded-chip bg-brand px-4 font-bold text-navy-900"
                        onClick={() => {
                            const np: StatsPage = {
                                id: uid(),
                                slug: `stats-${uid()}`,
                                title: "صفحة إحصائيات جديدة",
                                competition: "",
                                season: "",
                                source: "",
                                updatedAt: "",
                                teams: [{ id: uid(), name: "فريق جديد", players: [] }],
                            };
                            update([...pages, np]);
                            setSelectedId(np.id);
                        }}
                    >
                        + صفحة إحصائيات
                    </button>
                }
            />
            {error ? (
                <p
                    role="alert"
                    className="rounded-card border border-status-live/40 bg-status-live/10 px-4 py-3 font-bold text-status-live"
                >
                    {error}
                </p>
            ) : null}
            {dbMode === false ? (
                <p className="rounded-card border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm leading-7">
                    قاعدة البيانات أو جداول الإحصائيات غير متاحة حاليًا، فالحفظ على هذا الجهاز فقط
                    ومش هيظهر لباقي الزوار. شغّل npm run db:migrate ثم حدّث الصفحة.
                </p>
            ) : null}
            {error ? (
                <p role="alert" className="text-sm font-bold text-status-live">
                    غير محفوظ — صلّح الخطأ اللي فوق الأول، والتعديلات دي مش ظاهرة للزوار لحد ما
                    تتحفظ.
                </p>
            ) : dirty ? (
                <p className="text-sm font-bold text-amber-300">
                    غير محفوظ لسه — جارٍ الحفظ، استنى ثواني.
                </p>
            ) : saved ? (
                <p className="text-sm font-bold text-emerald-300">
                    {dbMode ? "اتحفظ في قاعدة البيانات ✅" : "اتحفظ على هذا الجهاز ✅"}
                </p>
            ) : null}

            <section className="rounded-panel border border-brand/40 bg-navy-900/60 p-5">
                <h2 className="font-display text-xl">رفع صورة ورقة إحصائيات</h2>
                <p className="mt-2 text-sm leading-7 text-ink-soft">
                    ارفع صورة ورقة إحصائيات رسمية (زي ورقة FIBA) والنظام هيقرأها ويحط الفرق
                    واللاعبين وأرقامهم في حقول معاينة قابلة للتعديل. القراءة الآلية ممكن تغلط في
                    أسماء أو أرقام، فلازم تراجع كل حاجة بنفسك، ومفيش أي حفظ غير لما تدوس «تأكيد
                    الإضافة».
                </p>
                <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void onSheet(f);
                        e.target.value = "";
                    }}
                />
                <button
                    type="button"
                    disabled={ocrBusy}
                    onClick={() => fileRef.current?.click()}
                    className="mt-3 min-h-11 rounded-chip bg-brand px-4 font-bold text-navy-900 disabled:opacity-50"
                >
                    {ocrBusy ? "جارٍ القراءة..." : "ارفع صورة الورقة"}
                </button>
                {ocrMsg ? <p className="mt-3 text-sm font-bold text-amber-300">{ocrMsg}</p> : null}
                {draft ? (
                    <div className="mt-5 flex flex-col gap-4">
                        {text("عنوان صفحة الإحصائيات المستخرجة", draft.title, (v) =>
                            setDraft({ ...draft, title: v }),
                        )}
                        {draft.teams.map((team) => (
                            <div key={team.id} className="rounded-card border border-white/10 p-3">
                                {text("اسم الفريق", team.name, (v) =>
                                    setDraft({
                                        ...draft,
                                        teams: draft.teams.map((t) =>
                                            t.id === team.id ? { ...t, name: v } : t,
                                        ),
                                    }),
                                )}
                                <div className="mt-3 flex flex-col gap-2">
                                    {team.players.map((p) => (
                                        <div
                                            key={p.id}
                                            className="grid gap-2 sm:grid-cols-4 lg:grid-cols-8"
                                        >
                                            {text("اللاعب", p.name, (v) =>
                                                patchDraftPlayer(team.id, p.id, { name: v }),
                                            )}
                                            {text("قميص", p.jersey, (v) =>
                                                patchDraftPlayer(team.id, p.id, { jersey: v }),
                                            )}
                                            {text("دقايق", p.minutes, (v) =>
                                                patchDraftPlayer(team.id, p.id, { minutes: v }),
                                            )}
                                            {text("تسجيل", p.shooting, (v) =>
                                                patchDraftPlayer(team.id, p.id, { shooting: v }),
                                            )}
                                            {(
                                                [
                                                    "points",
                                                    "rebounds",
                                                    "assists",
                                                    "efficiency",
                                                ] as const
                                            ).map((key) => (
                                                <Field
                                                    key={key}
                                                    label={
                                                        {
                                                            points: "نقاط",
                                                            rebounds: "ريباوند",
                                                            assists: "أسيست",
                                                            efficiency: "الكفاءة EF",
                                                        }[key]
                                                    }
                                                >
                                                    <input
                                                        type="number"
                                                        className={inputClasses}
                                                        value={p[key]}
                                                        onChange={(e) =>
                                                            patchDraftPlayer(team.id, p.id, {
                                                                [key]: Number(e.target.value),
                                                            })
                                                        }
                                                    />
                                                </Field>
                                            ))}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                        <div className="flex flex-wrap gap-3">
                            <button
                                type="button"
                                className="min-h-11 rounded-chip bg-emerald-400 px-5 font-bold text-navy-900"
                                onClick={() => {
                                    const err = validateStatsPage(draft);
                                    if (err) {
                                        setOcrMsg(err);
                                        return;
                                    }
                                    update([...pages, draft]);
                                    setSelectedId(draft.id);
                                    setDraft(null);
                                    setOcrMsg("اتضافت صفحة الإحصائيات ✅ راجعها في القائمة تحت.");
                                }}
                            >
                                تأكيد الإضافة
                            </button>
                            <button
                                type="button"
                                className="min-h-11 rounded-chip bg-white/10 px-5 font-bold"
                                onClick={() => {
                                    setDraft(null);
                                    setOcrMsg(null);
                                }}
                            >
                                إلغاء من غير حفظ
                            </button>
                        </div>
                    </div>
                ) : null}
            </section>

            <div className="flex flex-wrap gap-2">
                {/* retry4/6258: a dashboard save replaced the whole set
                    and the published U14 page vanished from /stats.
                    Re-adding it stays an explicit admin action (minors'
                    names never resurrect on their own). */}
                {pages.some((p) => p.slug === "u14-cairo-finals") ? null : (
                    <button
                        type="button"
                        className="min-h-11 rounded-chip bg-white/10 px-4 font-bold text-ink"
                        onClick={() => {
                            const seed = seedStatsPages();
                            update([...seed, ...pages]);
                            setSelectedId(seed[0]?.id ?? null);
                        }}
                    >
                        استيراد صفحة تحت 14 المنشورة سابقًا ونشرها من جديد
                    </button>
                )}
                {pages.map((p) => (
                    <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedId(p.id)}
                        className={`min-h-11 rounded-chip px-4 font-bold ${p.id === page.id ? "bg-brand text-navy-900" : "bg-white/10 text-ink"}`}
                    >
                        {p.title}
                    </button>
                ))}
            </div>

            <section className="grid gap-4 rounded-panel border border-white/10 bg-navy-900/60 p-5 md:grid-cols-2">
                {text("عنوان الصفحة", page.title, (v) => patchPage({ title: v }))}
                {text("البطولة / المنطقة", page.competition, (v) => patchPage({ competition: v }))}
                {text("الموسم", page.season, (v) => patchPage({ season: v }))}
                {text("الرابط المختصر (slug)", page.slug, (v) => patchPage({ slug: v }))}
                {text("المصدر", page.source, (v) => patchPage({ source: v }))}
                {text("تاريخ التحديث", page.updatedAt, (v) => patchPage({ updatedAt: v }))}
                <div className="flex flex-wrap items-center gap-3">
                    <Link href={`/stats/${page.slug}`} className="font-bold text-brand underline">
                        عرض الصفحة العامة
                    </Link>
                    <ConfirmDeleteButton
                        buttonLabel="حذف الصفحة"
                        className="min-h-11 rounded-chip bg-white/10 px-4 font-bold text-status-live"
                        title={`حذف صفحة «${page.title}»؟`}
                        description={
                            <p>
                                الصفحة هتتشال بكل اللي فيها (عدد الفرق: {page.teams.length}، وعدد
                                اللاعبين: {page.teams.reduce((n, t) => n + t.players.length, 0)}) من
                                قاعدة البيانات ومن صفحة الإحصائيات العامة لكل الزوار. مفيش تراجع بعد
                                الحذف.
                            </p>
                        }
                        onConfirm={() => {
                            const rest = pages.filter((p) => p.id !== page.id);
                            update(rest);
                            setSelectedId(rest[0]?.id ?? null);
                        }}
                    />
                    <button
                        type="button"
                        className="min-h-11 rounded-chip bg-white/10 px-4 font-bold"
                        onClick={() => {
                            const t = { id: uid(), name: "فريق جديد", players: [] };
                            patchPage({ teams: [...page.teams, t] });
                            setTimeout(
                                () =>
                                    document
                                        .getElementById(`stats-team-${t.id}`)
                                        ?.scrollIntoView({ behavior: "smooth", block: "center" }),
                                50,
                            );
                        }}
                    >
                        + فريق
                    </button>
                </div>
            </section>

            {page.teams.map((team) => (
                <section
                    key={team.id}
                    id={`stats-team-${team.id}`}
                    className="rounded-panel border border-white/10 bg-navy-900/60 p-5"
                >
                    <div className="flex flex-wrap items-end gap-3">
                        <div className="min-w-56 flex-1">
                            {text("اسم الفريق", team.name, (v) => patchTeam(team.id, { name: v }))}
                        </div>
                        <button
                            type="button"
                            className="min-h-11 rounded-chip bg-white/10 px-4 font-bold"
                            onClick={() => {
                                const np = emptyPlayer();
                                patchTeam(team.id, { players: [...team.players, np] });
                                setTimeout(
                                    () =>
                                        document
                                            .getElementById(`stats-player-${np.id}`)
                                            ?.scrollIntoView({
                                                behavior: "smooth",
                                                block: "center",
                                            }),
                                    50,
                                );
                            }}
                        >
                            + لاعب
                        </button>
                        <ConfirmDeleteButton
                            buttonLabel="حذف الفريق"
                            className="min-h-11 rounded-chip bg-white/10 px-4 font-bold text-status-live"
                            title={`حذف فريق «${team.name}»؟`}
                            description={
                                <p>
                                    الفريق هيتشال من صفحة «{page.title}» بكل لاعبينه وأرقامهم (عدد
                                    اللاعبين: {team.players.length})، وباقي فرق الصفحة مش هتتأثر.
                                    الحذف بيتحفظ فورًا على الجهاز ده ومفيش تراجع بعده.
                                </p>
                            }
                            onConfirm={() =>
                                patchPage({ teams: page.teams.filter((t) => t.id !== team.id) })
                            }
                        />
                    </div>
                    <div className="mt-4 flex flex-col gap-3">
                        {team.players.map((p) => (
                            <div
                                key={p.id}
                                id={`stats-player-${p.id}`}
                                className="grid gap-3 rounded-card border border-white/10 p-3 sm:grid-cols-3 lg:grid-cols-5"
                            >
                                {text("اسم اللاعب", p.name, (v) =>
                                    patchPlayer(team.id, p.id, { name: v }),
                                )}
                                {text("قميص", p.jersey, (v) =>
                                    patchPlayer(team.id, p.id, { jersey: v }),
                                )}
                                {text("دقايق (دقيقة:ثانية)", p.minutes, (v) =>
                                    patchPlayer(team.id, p.id, { minutes: v }),
                                )}
                                {text("تسجيل (ناجح/محاولات)", p.shooting, (v) =>
                                    patchPlayer(team.id, p.id, { shooting: v }),
                                )}
                                {NUM_FIELDS.map(([key, label]) => (
                                    <Field key={key} label={label}>
                                        <input
                                            type="number"
                                            className={inputClasses}
                                            value={Number(p[key])}
                                            onChange={(e) =>
                                                patchPlayer(team.id, p.id, {
                                                    [key]: Number(e.target.value),
                                                })
                                            }
                                        />
                                    </Field>
                                ))}
                                <div className="flex items-end gap-3">
                                    <span className="pb-3 text-sm font-bold text-emerald-300">
                                        كفاءة/ماتش: {efficiencyPerGame(p).toFixed(1)}
                                        {p.played < 5 ? " · بره الترتيب" : ""}
                                    </span>
                                    <ConfirmDeleteButton
                                        buttonLabel="حذف"
                                        className="min-h-11 rounded-chip bg-white/10 px-3 font-bold text-status-live"
                                        title={`حذف اللاعب «${p.name}»؟`}
                                        description={
                                            <p>
                                                اللاعب هيتشال من فريق «{team.name}» في صفحة «
                                                {page.title}» بكل أرقامه. الحذف بيتحفظ فورًا على
                                                الجهاز ده ومفيش تراجع بعده.
                                            </p>
                                        }
                                        onConfirm={() =>
                                            patchTeam(team.id, {
                                                players: team.players.filter((x) => x.id !== p.id),
                                            })
                                        }
                                    />
                                </div>
                            </div>
                        ))}
                        {team.players.length === 0 ? (
                            <p className="text-ink-soft">مفيش لاعبين لسه، دوس «+ لاعب».</p>
                        ) : null}
                    </div>
                </section>
            ))}
        </div>
    );
}
