"use client";

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react";
import {
    applyDelete,
    applyUpsert,
    clearOverlay,
    deleteGuard,
    loadOverlay,
    mergeDataset,
    resetOverlay,
    saveOverlay,
} from "@/lib/admin/repository";
import {
    adjustMatchStatusCounts,
    adjustNewsCategoryCounts,
    type MatchLike,
} from "@/lib/admin/counts-sync";
import type { ActivityEntry, AdminCollection, AdminDataset, AdminOverlay } from "@/lib/admin/types";
import { buildIndexes, type AdminIndexes } from "./helpers";
import {
    heavyStateAfterFullSeed,
    heavyStateAfterLiteSeed,
    initialHeavyState,
    missingHeavyCollections,
    withHeavyState,
    type HeavyCollectionsState,
} from "./heavy-collections";

// Admin data provider with two explicit modes, announced by
// GET /api/admin/seed:
//
//   "database" — dataset comes from Neon Postgres; upsert/remove call
//                PUT/DELETE /api/admin/entities and only change local
//                state after the server confirms. NO localStorage
//                overlay is applied (an old one is left untouched and
//                the admin is told it is being ignored).
//   "local"    — no DATABASE_URL on the server: the imported snapshot
//                plus the localStorage overlay, exactly the old demo
//                behaviour, with a clear local-mode warning in the UI.

export type AdminStatus = "loading" | "ready" | "error";
export type AdminMode = "database" | "local";

export type ToastKind = "success" | "error" | "info";
export type Toast = { id: number; kind: ToastKind; message: string };

export type DeleteGuardResult = { ok: boolean; reason?: string };

/** Where a save landed, for honest toast wording in the forms. */
export function savedWhere(mode: AdminMode | null): string {
    return mode === "database" ? "في قاعدة البيانات" : "محليًا";
}

type AdminContextValue = {
    status: AdminStatus;
    error: string | null;
    /** Null until the seed response announces it. */
    mode: AdminMode | null;
    dataset: AdminDataset | null;
    indexes: AdminIndexes | null;
    activity: ActivityEntry[];
    /** True when heavy collections (matches/participations/news) are
     * not fully loaded and arrive page by page (Stage 4 lite seed). */
    lite: boolean;
    /** Server COUNT(*) per collection (lite seed); null in local mode. */
    counts: Record<AdminCollection, number> | null;
    matchStatusCounts: Record<string, number>;
    newsCategoryCounts: Record<string, number>;
    matchesByMonth: {
        month: string;
        total: number;
        finished: number;
        scheduled: number;
        other: number;
    }[];
    /** Merge fetched page items into the dataset (edit forms, guards). */
    mergeItems: (collection: AdminCollection, items: readonly { id: string }[]) => void;
    /**
     * Load heavy collections in full, on demand (tools, participations
     * tab). No-op in local mode or once loaded. Resolves false when
     * the load failed (state is "error"; calling again retries).
     */
    ensureCollections: (collections: readonly AdminCollection[]) => Promise<boolean>;
    /** Per-heavy-collection load state, reset by every lite seed. */
    heavyState: HeavyCollectionsState;
    /**
     * Bumped on every successful seed load. Screens that ensure heavy
     * collections depend on it, so a lite re-seed (which empties them)
     * re-triggers their load instead of leaving an empty dataset.
     */
    seedGeneration: number;
    retry: () => void;
    /**
     * Insert or update one entity. Resolves true only when the save is
     * confirmed (server in database mode, overlay in local mode); on
     * false the provider has already toasted the failure and the caller
     * should keep its form open.
     */
    upsert: <T extends { id: string }>(
        collection: AdminCollection,
        entity: T,
        label: string,
        /** Server field error (e.g. slug_taken) for form setError. */
        onFieldError?: (info: {
            code?: string;
            field?: string;
            message: string;
        }) => void,
        /** Picker-resolution guards the server enforces (team club). */
        selectionGuards?: {
            clubId?: {
                state: "selected" | "explicit-none" | "pending" | "undecided";
                typedText?: string;
            };
        },
    ) => Promise<boolean>;
    /** Referential-integrity check before offering a delete. */
    guard: (collection: AdminCollection, id: string) => DeleteGuardResult;
    /** Delete one entity (guard re-checked client- and server-side). */
    remove: (collection: AdminCollection, id: string, label: string) => Promise<DeleteGuardResult>;
    /**
     * Local mode: drop every local edit, back to the seed.
     * Database mode: NEVER touches the database — refetches it and
     * explains that in a toast.
     */
    reset: () => void;
    toast: (message: string, kind?: ToastKind) => void;
};

const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdmin(): AdminContextValue {
    const value = useContext(AdminContext);
    if (!value) throw new Error("useAdmin must be used inside <AdminProvider>");
    return value;
}

/** Activity lives on the overlay in local mode; read it defensively. */
function overlayActivity(overlay: AdminOverlay | null): ActivityEntry[] {
    if (!overlay) return [];
    const activity = (overlay as { activity?: unknown }).activity;
    return Array.isArray(activity) ? (activity as ActivityEntry[]) : [];
}

function overlayHasEdits(overlay: AdminOverlay): boolean {
    return (
        Object.values(overlay.upserts).some((items) => (items?.length ?? 0) > 0) ||
        Object.values(overlay.deletes).some((items) => (items?.length ?? 0) > 0)
    );
}

const COLLECTION_KEYS = [
    "governorates",
    "competitions",
    "seasons",
    "stages",
    "groups",
    "participations",
    "clubs",
    "teams",
    "venues",
    "matches",
    "newsCategories",
    "news",
] as const;

function isAdminDataset(value: unknown): value is AdminDataset {
    if (typeof value !== "object" || value === null) return false;
    const record = value as Record<string, unknown>;
    return COLLECTION_KEYS.every((key) => Array.isArray(record[key]));
}

type SeedPayload = {
    mode: AdminMode;
    dataset: AdminDataset;
    activity: ActivityEntry[];
    warning?: string;
    lite?: boolean;
    counts?: Record<AdminCollection, number>;
    matchStatusCounts?: Record<string, number>;
    newsCategoryCounts?: Record<string, number>;
    matchesByMonth?: AdminContextValue["matchesByMonth"];
};

function isSeedPayload(value: unknown): value is SeedPayload {
    if (typeof value !== "object" || value === null) return false;
    const record = value as Record<string, unknown>;
    return (
        (record.mode === "database" || record.mode === "local") &&
        isAdminDataset(record.dataset) &&
        Array.isArray(record.activity)
    );
}

function redirectToLogin(): void {
    // Full reload on purpose: drop all dashboard state and let the proxy
    // re-evaluate the session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/admin/login?next=${encodeURIComponent(window.location.pathname)}`);
}

export function AdminProvider({ children }: { children: ReactNode }) {
    const [status, setStatus] = useState<AdminStatus>("loading");
    const [error, setError] = useState<string | null>(null);
    const [mode, setMode] = useState<AdminMode | null>(null);
    const [seed, setSeed] = useState<AdminDataset | null>(null);
    const [overlay, setOverlay] = useState<AdminOverlay | null>(null);
    const [dbDataset, setDbDataset] = useState<AdminDataset | null>(null);
    const [dbActivity, setDbActivity] = useState<ActivityEntry[]>([]);
    const [lite, setLite] = useState(false);
    const [counts, setCounts] = useState<Record<AdminCollection, number> | null>(null);
    const [matchStatusCounts, setMatchStatusCounts] = useState<Record<string, number>>({});
    const [newsCategoryCounts, setNewsCategoryCounts] = useState<Record<string, number>>({});
    const [matchesByMonth, setMatchesByMonth] = useState<AdminContextValue["matchesByMonth"]>([]);
    const [heavyState, setHeavyState] = useState<HeavyCollectionsState>(initialHeavyState);
    const [seedGeneration, setSeedGeneration] = useState(0);
    const seedGenerationRef = useRef(0);
    const ensureInFlightRef = useRef<Map<string, Promise<boolean>>>(new Map());
    const [toasts, setToasts] = useState<Toast[]>([]);
    const toastId = useRef(0);

    const toast = useCallback((message: string, kind: ToastKind = "success") => {
        toastId.current += 1;
        const id = toastId.current;
        setToasts((current) => [...current.slice(-3), { id, kind, message }]);
        window.setTimeout(() => {
            setToasts((current) => current.filter((item) => item.id !== id));
        }, 4500);
    }, []);

    // Fetch the dataset + mode on mount (and on retry / database reset).
    // State is only set inside promise callbacks, following the pattern
    // in following-view.tsx.
    const [attempt, setAttempt] = useState(0);
    // Once data has loaded, a failed REFETCH (e.g. the overview
    // "إعادة جلب البيانات من القاعدة" button during a transient Neon
    // hiccup) must never brick the dashboard: keep showing the last
    // good dataset, toast the failure, and auto-retry a few times.
    const hasLoadedRef = useRef(false);
    const autoRetriesRef = useRef(0);
    // The server caches the seed for a few minutes to save Neon
    // transfer; an explicit user refetch (retry / "إعادة جلب البيانات")
    // must bypass that cache (?force=1), while the initial mount and
    // automatic retries may be served from it.
    const forceNextFetchRef = useRef(false);
    // One seed fetch at a time: extra retry presses while a fetch is
    // already running would only abort and restart the same pull.
    const fetchInFlightRef = useRef(false);
    useEffect(() => {
        const controller = new AbortController();
        const force = forceNextFetchRef.current;
        forceNextFetchRef.current = false;
        fetchInFlightRef.current = true;
        fetch(`/api/admin/seed${force ? "?force=1" : ""}`, {
            headers: { accept: "application/json" },
            signal: controller.signal,
        })
            .then(async (response) => {
                if (response.status === 401 || response.status === 503) {
                    // Session expired (or the gate got locked): back to
                    // the login page instead of a generic load error.
                    redirectToLogin();
                    throw new Error(`seed request failed: ${response.status}`);
                }
                const payload: unknown = await response.json().catch(() => null);
                if (!response.ok) {
                    const serverError =
                        typeof payload === "object" &&
                        payload !== null &&
                        typeof (payload as { error?: unknown }).error === "string"
                            ? (payload as { error: string }).error
                            : null;
                    const failure = new Error(
                        serverError ?? `seed request failed: ${response.status}`,
                    ) as Error & { retryable?: boolean };
                    // The server marks permanent failures (quota/auth/
                    // missing tables) retryable:false — auto-retrying
                    // those would re-pull the whole dataset for nothing.
                    if (
                        typeof payload === "object" &&
                        payload !== null &&
                        (payload as { retryable?: unknown }).retryable === false
                    ) {
                        failure.retryable = false;
                    }
                    throw failure;
                }
                if (!isSeedPayload(payload)) {
                    throw new Error("seed payload is not a SeedPayload");
                }
                setMode(payload.mode);
                if (payload.mode === "database") {
                    setDbDataset(payload.dataset);
                    setDbActivity(payload.activity);
                    setLite(payload.lite === true);
                    setCounts(payload.counts ?? null);
                    setMatchStatusCounts(payload.matchStatusCounts ?? {});
                    setNewsCategoryCounts(payload.newsCategoryCounts ?? {});
                    setMatchesByMonth(payload.matchesByMonth ?? []);
                    // A lite seed REPLACES the dataset with empty heavy
                    // collections, so their load state resets too —
                    // otherwise ensureCollections() would no-op over
                    // matches: [] forever (the empty poll-tools bug).
                    setHeavyState(
                        payload.lite === true
                            ? heavyStateAfterLiteSeed()
                            : heavyStateAfterFullSeed(),
                    );
                    if (payload.warning) toast(payload.warning, "error");
                    // An old local overlay is NOT applied and NOT deleted:
                    // say so once, so nobody wonders where edits went.
                    try {
                        if (overlayHasEdits(loadOverlay())) {
                            toast(
                                "فيه تعديلات محلية قديمة محفوظة على الجهاز ده. في وضع قاعدة البيانات هي مش مطبقة ومش اتمسحت — البيانات المعروضة من قاعدة البيانات فقط.",
                                "info",
                            );
                        }
                    } catch {
                        // Reading the overlay is best-effort here.
                    }
                } else {
                    let localOverlay: AdminOverlay;
                    try {
                        localOverlay = loadOverlay();
                    } catch {
                        // A corrupt local overlay must not brick the
                        // dashboard: drop it and start from the seed,
                        // saying so out loud.
                        clearOverlay();
                        localOverlay = loadOverlay();
                        toast(
                            "التعديلات المحلية المحفوظة كانت تالفة وتم حذفها، ورجعنا لبيانات الموقع الأصلية.",
                            "error",
                        );
                    }
                    setSeed(payload.dataset);
                    setOverlay(localOverlay);
                    setHeavyState(heavyStateAfterFullSeed());
                }
                seedGenerationRef.current += 1;
                setSeedGeneration(seedGenerationRef.current);
                hasLoadedRef.current = true;
                autoRetriesRef.current = 0;
                setError(null);
                setStatus("ready");
            })
            .catch((caught: unknown) => {
                if (controller.signal.aborted) return;
                const retryable =
                    !(caught instanceof Error) ||
                    (caught as Error & { retryable?: boolean }).retryable !== false;
                const message =
                    caught instanceof Error && /[\u0600-\u06FF]/.test(caught.message)
                        ? caught.message
                        : "تعذّر تحميل بيانات الداشبورد من الخادم. تأكد إن الموقع شغال وحاول مرة أخرى.";
                if (hasLoadedRef.current) {
                    // Refetch failed but we still hold the last good
                    // dataset: stay ready, warn, auto-retry (max 3).
                    setStatus("ready");
                    toast(
                        `إعادة جلب البيانات فشلت مؤقتًا، والداشبورد شغال بآخر بيانات سليمة. ${message}`,
                        "error",
                    );
                    if (retryable && autoRetriesRef.current < 3) {
                        autoRetriesRef.current += 1;
                        window.setTimeout(() => {
                            setAttempt((current) => current + 1);
                        }, 5000 * autoRetriesRef.current);
                    }
                    return;
                }
                setStatus("error");
                setError(message);
            })
            .finally(() => {
                if (!controller.signal.aborted) fetchInFlightRef.current = false;
            });
        return () => controller.abort();
    }, [attempt, toast]);

    const dataset = useMemo<AdminDataset | null>(() => {
        if (mode === "database") return dbDataset;
        if (!seed || !overlay) return null;
        return mergeDataset(seed, overlay);
    }, [mode, dbDataset, seed, overlay]);

    const indexes = useMemo<AdminIndexes | null>(
        () => (dataset ? buildIndexes(dataset) : null),
        [dataset],
    );

    const persist = useCallback(
        (next: AdminOverlay) => {
            try {
                saveOverlay(next);
            } catch {
                toast(
                    "تعذّر حفظ التعديل على هذا الجهاز (مساحة التخزين المحلية ممتلئة غالبًا). التعديل ظاهر دلوقتي لكنه ممكن يضيع عند تحديث الصفحة.",
                    "error",
                );
            }
            setOverlay(next);
        },
        [toast],
    );

    /** One mutation call; resolves the parsed body or toasts + null. */
    const mutate = useCallback(
        async (
            method: "PUT" | "DELETE",
            body: Record<string, unknown>,
            onFieldError?: (info: {
                code?: string;
                field?: string;
                message: string;
            }) => void,
        ): Promise<Record<string, unknown> | null> => {
            let response: Response;
            try {
                response = await fetch("/api/admin/entities", {
                    method,
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify(body),
                });
            } catch {
                toast(
                    "تعذّر الاتصال بالخادم، فالتعديل لم يُحفظ في قاعدة البيانات. راجع الاتصال وحاول مرة أخرى.",
                    "error",
                );
                return null;
            }
            if (response.status === 401) {
                toast("انتهت جلسة الدخول. سجّل الدخول مرة أخرى.", "error");
                redirectToLogin();
                return null;
            }
            const payload: unknown = await response.json().catch(() => null);
            if (!response.ok) {
                const serverError =
                    typeof payload === "object" &&
                    payload !== null &&
                    typeof (payload as { error?: unknown }).error === "string"
                        ? (payload as { error: string }).error
                        : "رفض الخادم الحفظ من غير سبب واضح. التعديل لم يُحفظ.";
                if (onFieldError && typeof payload === "object" && payload !== null) {
                    const code = (payload as { code?: unknown }).code;
                    const field = (payload as { field?: unknown }).field;
                    if (typeof field === "string") {
                        onFieldError({
                            code: typeof code === "string" ? code : undefined,
                            field,
                            message: serverError,
                        });
                    }
                }
                toast(serverError, "error");
                return null;
            }
            return (payload ?? {}) as Record<string, unknown>;
        },
        [toast],
    );

    const upsert = useCallback(
        async (
            collection: AdminCollection,
            entity: { id: string },
            label: string,
            onFieldError?: (info: {
                code?: string;
                field?: string;
                message: string;
            }) => void,
            selectionGuards?: {
                clubId?: {
                    state: "selected" | "explicit-none" | "pending" | "undecided";
                    typedText?: string;
                };
            },
        ): Promise<boolean> => {
            if (mode === "database") {
                // Optimistic lock: send the version this tab read
                // (null when the entity is not in the loaded dataset,
                // i.e. a create). A stale tab gets a clear 409 toast
                // instead of overwriting the newer save.
                const current = (
                    dbDataset?.[collection] as { id: string; version?: unknown }[] | undefined
                )?.find((item) => item.id === entity.id);
                const expectedVersion =
                    current && typeof current.version === "number" ? current.version : null;
                const result = await mutate(
                    "PUT",
                    {
                        collection,
                        entity,
                        label,
                        expectedVersion,
                        ...(selectionGuards ? { selectionGuards } : {}),
                    },
                    onFieldError,
                );
                if (!result) return false;
                // Apply exactly what the server saved (it may normalize
                // fields, e.g. a participation id or match updatedAt).
                const saved =
                    typeof result.entity === "object" &&
                    result.entity !== null &&
                    typeof (result.entity as { id?: unknown }).id === "string"
                        ? (result.entity as { id: string })
                        : entity;
                setDbDataset((current) => {
                    if (!current) return current;
                    const items = current[collection] as { id: string }[];
                    const next = items.some((item) => item.id === saved.id)
                        ? items.map((item) => (item.id === saved.id ? saved : item))
                        : [...items, saved];
                    return { ...current, [collection]: next };
                });
                if (result.action === "create") {
                    setCounts((current) =>
                        current
                            ? { ...current, [collection]: (current[collection] ?? 0) + 1 }
                            : current,
                    );
                }
                // Derived buckets follow the save in this tab too, so
                // overview/news counts never lag the lists just edited.
                if (collection === "matches") {
                    setMatchStatusCounts((counts) =>
                        adjustMatchStatusCounts(
                            counts,
                            result.action === "create"
                                ? null
                                : ((current as unknown as MatchLike | undefined) ?? null),
                            saved as unknown as MatchLike,
                        ),
                    );
                }
                if (collection === "news") {
                    setNewsCategoryCounts((counts) =>
                        adjustNewsCategoryCounts(
                            counts,
                            result.action === "create"
                                ? null
                                : ((current as { categoryId?: string } | undefined)?.categoryId ??
                                      null),
                            (saved as { categoryId?: string }).categoryId ?? null,
                        ),
                    );
                }
                setDbActivity((current) =>
                    [
                        {
                            id: `local-${Date.now()}`,
                            at: new Date().toISOString(),
                            action:
                                result.action === "create"
                                    ? ("create" as const)
                                    : ("update" as const),
                            collection,
                            entityId: saved.id,
                            label,
                        },
                        ...current,
                    ].slice(0, 50),
                );
                return true;
            }
            if (!overlay) return false;
            persist(applyUpsert(overlay, collection, entity, label));
            return true;
        },
        [mode, mutate, overlay, persist, dbDataset],
    );

    const guard = useCallback(
        (collection: AdminCollection, id: string): DeleteGuardResult => {
            if (!dataset) return { ok: false, reason: "البيانات لسه بتتحمل." };
            return deleteGuard(dataset, collection, id);
        },
        [dataset],
    );

    const remove = useCallback(
        async (
            collection: AdminCollection,
            id: string,
            label: string,
        ): Promise<DeleteGuardResult> => {
            if (!dataset) return { ok: false, reason: "البيانات لسه بتتحمل." };
            const verdict = deleteGuard(dataset, collection, id);
            if (!verdict.ok) return verdict;
            if (mode === "database") {
                const current = (dataset[collection] as { id: string; version?: unknown }[]).find(
                    (item) => item.id === id,
                );
                const expectedVersion =
                    current && typeof current.version === "number" ? current.version : null;
                const result = await mutate("DELETE", {
                    collection,
                    id,
                    label,
                    expectedVersion,
                });
                if (!result) {
                    return {
                        ok: false,
                        reason: "تعذّر الحذف من قاعدة البيانات (السبب ظهر في التنبيه).",
                    };
                }
                setDbDataset((current) => {
                    if (!current) return current;
                    const items = current[collection] as { id: string }[];
                    return {
                        ...current,
                        [collection]: items.filter((item) => item.id !== id),
                    };
                });
                setCounts((current) =>
                    current
                        ? {
                              ...current,
                              [collection]: Math.max(0, (current[collection] ?? 1) - 1),
                          }
                        : current,
                );
                if (collection === "matches" && current) {
                    setMatchStatusCounts((counts) =>
                        adjustMatchStatusCounts(counts, current as unknown as MatchLike, null),
                    );
                }
                if (collection === "news" && current) {
                    setNewsCategoryCounts((counts) =>
                        adjustNewsCategoryCounts(
                            counts,
                            (current as { categoryId?: string }).categoryId ?? null,
                            null,
                        ),
                    );
                }
                setDbActivity((current) =>
                    [
                        {
                            id: `local-${Date.now()}`,
                            at: new Date().toISOString(),
                            action: "delete" as const,
                            collection,
                            entityId: id,
                            label,
                        },
                        ...current,
                    ].slice(0, 50),
                );
                return { ok: true };
            }
            if (!overlay) return { ok: false, reason: "البيانات لسه بتتحمل." };
            persist(applyDelete(overlay, collection, id, label));
            return { ok: true };
        },
        [mode, mutate, overlay, dataset, persist],
    );

    const mergeItems = useCallback(
        (collection: AdminCollection, items: readonly { id: string }[]) => {
            if (items.length === 0) return;
            const mergeInto = (dataset: AdminDataset | null): AdminDataset | null => {
                if (!dataset) return dataset;
                const current = dataset[collection] as { id: string }[];
                const byId = new Map(current.map((item) => [item.id, item]));
                let changed = false;
                for (const item of items) {
                    if (byId.get(item.id) !== item) {
                        byId.set(item.id, item);
                        changed = true;
                    }
                }
                if (!changed) return dataset;
                return { ...dataset, [collection]: [...byId.values()] };
            };
            if (mode === "database") setDbDataset(mergeInto);
            else setSeed(mergeInto);
        },
        [mode],
    );

    const ensureCollections = useCallback(
        async (collections: readonly AdminCollection[]): Promise<boolean> => {
            if (mode !== "database") return true;
            const missing = missingHeavyCollections(heavyState, collections);
            if (missing.length === 0) return true;
            const flightKey = [...missing].sort().join(",");
            const inFlight = ensureInFlightRef.current.get(flightKey);
            if (inFlight) return inFlight;
            const generation = seedGenerationRef.current;
            setHeavyState((current) => withHeavyState(current, missing, "loading"));
            const flight = (async (): Promise<boolean> => {
                try {
                    const response = await fetch("/api/admin/seed?full=1", {
                        headers: { accept: "application/json" },
                    });
                    if (!response.ok) throw new Error(`seed full failed: ${response.status}`);
                    const payload: unknown = await response.json();
                    if (!isSeedPayload(payload)) throw new Error("seed payload invalid");
                    // A newer seed landed mid-flight and reset the
                    // heavy state; its screens re-ensure on the new
                    // generation, so this stale payload must not mark
                    // anything ready over it.
                    if (seedGenerationRef.current !== generation) return false;
                    setDbDataset((current) => {
                        if (!current) return payload.dataset;
                        const next = { ...current };
                        for (const collection of missing) {
                            (next as Record<AdminCollection, unknown>)[collection] =
                                payload.dataset[collection];
                        }
                        return next;
                    });
                    setHeavyState((current) => withHeavyState(current, missing, "ready"));
                    return true;
                } catch {
                    if (seedGenerationRef.current === generation) {
                        setHeavyState((current) => withHeavyState(current, missing, "error"));
                        toast(
                            "تعذّر تحميل البيانات الكاملة لهذه الشاشة من قاعدة البيانات. حاول مرة أخرى.",
                            "error",
                        );
                    }
                    return false;
                } finally {
                    ensureInFlightRef.current.delete(flightKey);
                }
            })();
            ensureInFlightRef.current.set(flightKey, flight);
            return flight;
        },
        [mode, toast, heavyState],
    );

    const retry = useCallback(() => {
        // A fetch is already running (and the server dedupes pulls):
        // pressing again must not restart the same dataset transfer.
        if (fetchInFlightRef.current) return;
        // Explicit refetch = real database pull, bypassing the
        // server seed cache.
        forceNextFetchRef.current = true;
        // Only show the full loading screen when nothing has loaded yet;
        // a refetch keeps the current dataset on screen.
        if (!hasLoadedRef.current) setStatus("loading");
        setError(null);
        autoRetriesRef.current = 0;
        setAttempt((current) => current + 1);
    }, []);

    const reset = useCallback(() => {
        if (mode === "database") {
            // Reset must never wipe the database: refetch it instead.
            toast(
                "في وضع قاعدة البيانات مفيش إعادة تعيين بتمسح البيانات. جارٍ إعادة جلب البيانات من قاعدة البيانات كما هي.",
                "info",
            );
            retry();
            return;
        }
        persist(resetOverlay());
    }, [mode, persist, retry, toast]);

    const value = useMemo<AdminContextValue>(
        () => ({
            status,
            error,
            mode,
            dataset,
            indexes,
            activity: mode === "database" ? dbActivity : overlayActivity(overlay),
            lite: mode === "database" && lite,
            counts: mode === "database" ? counts : null,
            matchStatusCounts,
            newsCategoryCounts,
            matchesByMonth,
            mergeItems,
            ensureCollections,
            heavyState,
            seedGeneration,
            retry,
            upsert,
            guard,
            remove,
            reset,
            toast,
        }),
        [
            status,
            error,
            mode,
            dataset,
            indexes,
            dbActivity,
            overlay,
            lite,
            counts,
            matchStatusCounts,
            newsCategoryCounts,
            matchesByMonth,
            mergeItems,
            ensureCollections,
            heavyState,
            seedGeneration,
            retry,
            upsert,
            guard,
            remove,
            reset,
            toast,
        ],
    );

    return (
        <AdminContext.Provider value={value}>
            {children}
            {/* Toasts: success / error / info, announced to screen readers */}
            <div
                aria-live="polite"
                className="pointer-events-none fixed inset-x-4 bottom-4 z-[80] flex flex-col items-center gap-2 sm:inset-x-auto sm:start-6 sm:items-start"
            >
                {toasts.map((item) => (
                    <div
                        key={item.id}
                        role={item.kind === "error" ? "alert" : "status"}
                        className={`glass-strong pointer-events-auto w-full max-w-md rounded-card px-4 py-3 text-sm font-medium shadow-glass ${
                            item.kind === "error"
                                ? "border-status-live/50 text-status-live"
                                : item.kind === "info"
                                  ? "text-ink"
                                  : "border-status-scheduled/50 text-status-scheduled"
                        }`}
                    >
                        {item.message}
                    </div>
                ))}
            </div>
        </AdminContext.Provider>
    );
}
