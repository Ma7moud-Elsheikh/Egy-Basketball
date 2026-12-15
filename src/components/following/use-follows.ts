"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
    FOLLOWS_CHANGED_EVENT,
    FOLLOWS_STORAGE_KEY,
    isFollowing,
    parseFollows,
    readFollows,
    toggleFollow,
    writeFollows,
    type FollowEntry,
    type FollowKind,
} from "@/lib/follows";

// Snapshot cache: useSyncExternalStore needs a stable reference between
// reads, so the parsed list is cached against the raw stored string.
let cachedRaw: string | null | undefined;
let cachedFollows: FollowEntry[] = [];

function getSnapshot(): FollowEntry[] {
    let raw: string | null = null;
    try {
        raw = window.localStorage.getItem(FOLLOWS_STORAGE_KEY);
    } catch {
        raw = null;
    }
    if (raw !== cachedRaw) {
        cachedRaw = raw;
        cachedFollows = parseFollows(raw);
    }
    return cachedFollows;
}

const EMPTY: FollowEntry[] = [];

function subscribe(onChange: () => void): () => void {
    window.addEventListener(FOLLOWS_CHANGED_EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
        window.removeEventListener(FOLLOWS_CHANGED_EVENT, onChange);
        window.removeEventListener("storage", onChange);
    };
}

/**
 * Device-local follows (localStorage, no account). `ready` is false during
 * server rendering/hydration, so buttons never flash the wrong state.
 */
export function useFollows() {
    const follows = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
    const ready = useSyncExternalStore(
        subscribe,
        () => true,
        () => false,
    );

    const toggle = useCallback((entry: FollowEntry) => {
        writeFollows(toggleFollow(readFollows(), entry));
    }, []);

    const following = useCallback(
        (kind: FollowKind, id: string) => isFollowing(follows, kind, id),
        [follows],
    );

    return { follows, ready, toggle, following };
}
