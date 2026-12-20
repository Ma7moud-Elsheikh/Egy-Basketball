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

// Admin data provider: fetches the seed dataset once, merges the local
// overlay (edits saved on this device only) and exposes CRUD actions.
// This is a local demo mode — nothing here talks to a real backend and
// edits never reach the public site.

export type AdminStatus = "loading" | "ready" | "error";

export type ToastKind = "success" | "error" | "info";
export type Toast = { id: number; kind: ToastKind; message: string };

export type DeleteGuardResult = { ok: boolean; reason?: string };

type AdminContextValue = {
    status: AdminStatus;
    error: string | null;
    dataset: AdminDataset | null;
    indexes: AdminIndexes | null;
    activity: ActivityEntry[];
    retry: () => void;
    /** Insert or update one entity and persist the overlay locally. */
    upsert: <T extends { id: string }>(
        collection: AdminCollection,
        entity: T,
        label: string,
    ) => void;
    /** Referential-integrity check before offering a delete. */
    guard: (collection: AdminCollection, id: string) => DeleteGuardResult;
    /** Delete one entity (guard is re-checked; returns its verdict). */
    remove: (
        collection: AdminCollection,
        id: string,
        label: string,
    ) => DeleteGuardResult;
    /** Drop every local edit and return to the seed data. */
    reset: () => void;
    toast: (message: string, kind?: ToastKind) => void;
};

const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdmin(): AdminContextValue {
    const value = useContext(AdminContext);
    if (!value) throw new Error("useAdmin must be used inside <AdminProvider>");
    return value;
}

/** Activity lives on the overlay; read it defensively. */
function overlayActivity(overlay: AdminOverlay | null): ActivityEntry[] {
    if (!overlay) return [];
    const activity = (overlay as { activity?: unknown }).activity;
    return Array.isArray(activity) ? (activity as ActivityEntry[]) : [];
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

export function AdminProvider({ children }: { children: ReactNode }) {
    const [status, setStatus] = useState<AdminStatus>("loading");
    const [error, setError] = useState<string | null>(null);
    const [seed, setSeed] = useState<AdminDataset | null>(null);
    const [overlay, setOverlay] = useState<AdminOverlay | null>(null);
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

    // Fetch the seed on mount (and on retry). State is only set inside
    // promise callbacks, following the pattern in following-view.tsx.
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        fetch("/api/admin/seed", {
            headers: { accept: "application/json" },
            signal: controller.signal,
        })
            .then(async (response) => {
                if (response.status === 401 || response.status === 503) {
                    // Session expired (or the gate got locked): back to
                    // the login page instead of a generic load error.
                    // Full reload on purpose: drop all dashboard state
                    // and let the proxy re-evaluate the session.
                    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                    window.location.assign(
                        `/admin/login?next=${encodeURIComponent(window.location.pathname)}`,
                    );
                    throw new Error(`seed request failed: ${response.status}`);
                }
                if (!response.ok) {
                    throw new Error(`seed request failed: ${response.status}`);
                }
                const payload: unknown = await response.json();
                if (!isAdminDataset(payload)) {
                    throw new Error("seed payload is not an AdminDataset");
                }
                let localOverlay: AdminOverlay;
                try {
                    localOverlay = loadOverlay();
                } catch {
                    // A corrupt local overlay must not brick the dashboard:
                    // drop it and start from the seed, saying so out loud.
                    clearOverlay();
                    localOverlay = loadOverlay();
                    toast(
                        "التعديلات المحلية المحفوظة كانت تالفة وتم حذفها، ورجعنا لبيانات الموقع الأصلية.",
                        "error",
                    );
                }
                setSeed(payload);
                setOverlay(localOverlay);
                setStatus("ready");
            })
            .catch(() => {
                if (controller.signal.aborted) return;
                setStatus("error");
                setError(
                    "تعذّر تحميل بيانات الداشبورد من الخادم المحلي. تأكد إن الموقع شغال وحاول مرة أخرى.",
                );
            });
        return () => controller.abort();
    }, [attempt, toast]);

    const dataset = useMemo<AdminDataset | null>(() => {
        if (!seed || !overlay) return null;
        return mergeDataset(seed, overlay);
    }, [seed, overlay]);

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

    const upsert = useCallback(
        (collection: AdminCollection, entity: { id: string }, label: string) => {
            if (!overlay) return;
            persist(applyUpsert(overlay, collection, entity, label));
        },
        [overlay, persist],
    );

    const guard = useCallback(
        (collection: AdminCollection, id: string): DeleteGuardResult => {
            if (!dataset) return { ok: false, reason: "البيانات لسه بتتحمل." };
            return deleteGuard(dataset, collection, id);
        },
        [dataset],
    );

    const remove = useCallback(
        (
            collection: AdminCollection,
            id: string,
            label: string,
        ): DeleteGuardResult => {
            if (!overlay || !dataset) {
                return { ok: false, reason: "البيانات لسه بتتحمل." };
            }
            const verdict = deleteGuard(dataset, collection, id);
            if (!verdict.ok) return verdict;
            persist(applyDelete(overlay, collection, id, label));
            return { ok: true };
        },
        [overlay, dataset, persist],
    );

    const reset = useCallback(() => {
        const fresh = resetOverlay();
        // resetOverlay may either return the fresh overlay or only clear
        // storage; support both shapes without assuming.
        if (fresh && typeof fresh === "object") {
            persist(fresh as AdminOverlay);
        } else {
            clearOverlay();
            setOverlay(loadOverlay());
        }
    }, [persist]);

    const value = useMemo<AdminContextValue>(
        () => ({
            status,
            error,
            dataset,
            indexes,
            activity: overlayActivity(overlay),
            retry: () => {
                setStatus("loading");
                setError(null);
                setAttempt((current) => current + 1);
            },
            upsert,
            guard,
            remove,
            reset,
            toast,
        }),
        [status, error, dataset, indexes, overlay, upsert, guard, remove, reset, toast],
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
