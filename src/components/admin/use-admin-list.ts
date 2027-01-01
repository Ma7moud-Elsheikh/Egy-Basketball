"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AdminCollection } from "@/lib/admin/types";
import { useAdmin } from "./admin-provider";

// Server-paginated dashboard list (Stage 4). In database mode the page
// comes from GET /api/admin/list (search/sort/pagination in Postgres)
// and its items merge into the provider dataset so edit forms, the
// optimistic lock and row rendering keep working unchanged. In local
// mode `enabled` is false and screens keep their client-side filtering
// over the overlay dataset.

export type AdminListParams = {
    q?: string;
    page: number;
    pageSize: number;
    sort?: string;
    dir?: "asc" | "desc";
    filters?: Record<string, string>;
};

export type AdminListState<T extends { id: string }> = {
    items: T[];
    total: number;
    pageCount: number;
    loading: boolean;
    error: string | null;
    refresh: () => void;
};

export function useAdminList<T extends { id: string }>(
    collection: AdminCollection,
    params: AdminListParams,
    enabled: boolean,
): AdminListState<T> {
    const { dataset, mergeItems, counts } = useAdmin();
    const [state, setState] = useState<{
        items: T[];
        total: number;
        error: string | null;
        /** Request key this state answers; loading = key mismatch. */
        settledKey: string;
    }>({ items: [], total: 0, error: null, settledKey: "" });
    const [refreshTick, setRefreshTick] = useState(0);
    const refresh = useCallback(() => setRefreshTick((tick) => tick + 1), []);

    // Debounce the search text so typing does not fire a query per key.
    // 180ms keeps the list feeling live; `loading` below covers this
    // window too, so the spinner never claims "done" mid-typing.
    const [debouncedQ, setDebouncedQ] = useState(params.q ?? "");
    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedQ(params.q ?? ""), 180);
        return () => window.clearTimeout(timer);
    }, [params.q]);

    const filtersKey = JSON.stringify(params.filters ?? {});
    const collectionCount = counts?.[collection];
    const firstCountRef = useRef<number | undefined>(undefined);
    useEffect(() => {
        // A create/delete changed the server count: refetch the page so
        // totals and rows stay honest without a manual reload.
        if (firstCountRef.current === undefined) {
            firstCountRef.current = collectionCount;
            return;
        }
        if (collectionCount !== firstCountRef.current) {
            firstCountRef.current = collectionCount;
            refresh();
        }
    }, [collectionCount, refresh]);

    useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        const search = new URLSearchParams({
            collection,
            page: String(params.page),
            pageSize: String(params.pageSize),
        });
        if (debouncedQ.trim()) search.set("q", debouncedQ.trim());
        if (params.sort) search.set("sort", params.sort);
        if (params.dir) search.set("dir", params.dir);
        for (const [field, value] of Object.entries(
            JSON.parse(filtersKey) as Record<string, string>,
        )) {
            if (value) search.set(field, value);
        }
        const requestKey = search.toString() + `#${refreshTick}`;
        fetch(`/api/admin/list?${search.toString()}`, {
            headers: { accept: "application/json" },
            signal: controller.signal,
        })
            .then(async (response) => {
                const payload: unknown = await response.json().catch(() => null);
                if (!response.ok) {
                    const message =
                        typeof payload === "object" &&
                        payload !== null &&
                        typeof (payload as { error?: unknown }).error === "string"
                            ? (payload as { error: string }).error
                            : "تعذّر جلب القائمة من الخادم.";
                    throw new Error(message);
                }
                const data = payload as { items: T[]; total: number };
                mergeItems(collection, data.items);
                setState({
                    items: data.items,
                    total: data.total,
                    error: null,
                    settledKey: requestKey,
                });
            })
            .catch((caught: unknown) => {
                if (controller.signal.aborted) return;
                setState((current) => ({
                    ...current,
                    settledKey: requestKey,
                    error:
                        caught instanceof Error
                            ? caught.message
                            : "تعذّر جلب القائمة من الخادم.",
                }));
            });
        return () => controller.abort();
    }, [
        enabled,
        collection,
        debouncedQ,
        params.page,
        params.pageSize,
        params.sort,
        params.dir,
        filtersKey,
        refreshTick,
        mergeItems,
    ]);

    // Reflect edits/deletes done through the provider immediately: rows
    // show the dataset copy, deleted rows disappear.
    const items = useMemo(() => {
        if (!enabled || !dataset) return state.items;
        const byId = new Map(
            (dataset[collection] as { id: string }[]).map((item) => [item.id, item]),
        );
        return state.items
            .map((item) => (byId.get(item.id) as T | undefined) ?? null)
            .filter((item): item is T => item !== null);
    }, [enabled, dataset, collection, state.items]);

    const currentKey = (() => {
        const search = new URLSearchParams({
            collection,
            page: String(params.page),
            pageSize: String(params.pageSize),
        });
        if (debouncedQ.trim()) search.set("q", debouncedQ.trim());
        if (params.sort) search.set("sort", params.sort);
        if (params.dir) search.set("dir", params.dir);
        for (const [field, value] of Object.entries(params.filters ?? {})) {
            if (value) search.set(field, value);
        }
        return search.toString() + `#${refreshTick}`;
    })();

    return {
        items,
        total: state.total,
        pageCount: Math.max(1, Math.ceil(state.total / params.pageSize)),
        // Loading covers the debounce window as well as the fetch:
        // typed-but-not-yet-queried text means results are stale.
        loading:
            enabled &&
            ((params.q ?? "") !== debouncedQ || state.settledKey !== currentKey),
        error: state.error,
        refresh,
    };
}
