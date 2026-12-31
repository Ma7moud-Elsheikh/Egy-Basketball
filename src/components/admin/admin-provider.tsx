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
import type {
    ActivityEntry,
    AdminCollection,
    AdminDataset,
    AdminOverlay,
} from "@/lib/admin/types";
import { buildIndexes, type AdminIndexes } from "./helpers";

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
    ) => Promise<boolean>;
    /** Referential-integrity check before offering a delete. */
    guard: (collection: AdminCollection, id: string) => DeleteGuardResult;
    /** Delete one entity (guard re-checked client- and server-side). */
    remove: (
        collection: AdminCollection,
        id: string,
        label: string,
    ) => Promise<DeleteGuardResult>;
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
    window.location.assign(
        `/admin/login?next=${encodeURIComponent(window.location.pathname)}`,
    );
}

export function AdminProvider({ children }: { children: ReactNode }) {
    const [status, setStatus] = useState<AdminStatus>("loading");
    const [error, setError] = useState<string | null>(null);
    const [mode, setMode] = useState<AdminMode | null>(null);
    const [seed, setSeed] = useState<AdminDataset | null>(null);
    const [overlay, setOverlay] = useState<AdminOverlay | null>(null);
    const [dbDataset, setDbDataset] = useState<AdminDataset | null>(null);
    const [dbActivity, setDbActivity] = useState<ActivityEntry[]>([]);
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
                            ? ((payload as { error: string }).error)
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
                }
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
                    caught instanceof Error &&
                    /[\u0600-\u06FF]/.test(caught.message)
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
        ): Promise<boolean> => {
            if (mode === "database") {
                const result = await mutate("PUT", { collection, entity, label });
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
        [mode, mutate, overlay, persist],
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
                const result = await mutate("DELETE", { collection, id, label });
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
