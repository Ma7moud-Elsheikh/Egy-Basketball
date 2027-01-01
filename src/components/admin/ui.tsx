"use client";

import {
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent as ReactKeyboardEvent,
    type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CloseIcon, PencilIcon, SearchIcon, TrashIcon } from "@/components/ui/icons";
import type { AdminCollection } from "@/lib/admin/types";
import { useAdmin } from "./admin-provider";
import {
    exactOptionMatch,
    isPendingSelection,
    matchesSearch,
    normalizeSearch,
} from "./helpers";

// Shared building blocks for the admin screens: form fields, modal,
// confirm dialog, pagination and the guarded delete action. All copy is
// Arabic and every control keeps a 44px touch target.

export const inputClasses =
    "min-h-11 w-full min-w-0 rounded-chip border border-white/15 bg-navy-900/70 px-3 py-2 text-base text-ink placeholder:text-ink-soft disabled:cursor-not-allowed disabled:opacity-50";

export function PageHeader({
    title,
    description,
    action,
}: {
    title: string;
    description?: string;
    action?: ReactNode;
}) {
    return (
        <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
                <h1 className="font-display text-3xl leading-tight sm:text-4xl">
                    {title}
                </h1>
                <span
                    aria-hidden="true"
                    className="mt-2 block h-1 w-20 rounded-full bg-brand"
                />
                {description ? (
                    <p className="mt-3 max-w-2xl text-ink-soft">{description}</p>
                ) : null}
            </div>
            {action ? <div className="shrink-0">{action}</div> : null}
        </div>
    );
}

export function Field({
    label,
    error,
    hint,
    children,
    className = "",
    describedById,
}: {
    label: string;
    error?: string;
    hint?: string;
    children: ReactNode;
    className?: string;
    /**
     * Id of the control inside; the hint/error get `${describedById}-hint`
     * / `-error` ids so the control can point aria-describedby at them.
     */
    describedById?: string;
}) {
    return (
        <div className={`min-w-0 ${className}`}>
            <span className="mb-1.5 block text-sm font-bold text-ink-soft">
                {label}
            </span>
            {children}
            {hint && !error ? (
                <span
                    id={describedById ? `${describedById}-hint` : undefined}
                    className="mt-1 block text-sm text-ink-soft"
                >
                    {hint}
                </span>
            ) : null}
            {error ? (
                <span
                    id={describedById ? `${describedById}-error` : undefined}
                    role="alert"
                    className="mt-1 block text-sm text-status-live"
                >
                    {error}
                </span>
            ) : null}
        </div>
    );
}

/** The one pending-picker message, shared by the picker and its forms. */
export function pendingSelectionMessage(label: string): string {
    return `اختر ${label} من الاقتراحات أو امسح الاسم المكتوب.`;
}

export type SelectOption = { value: string; label: string };

export function SelectField({
    label,
    value,
    onChange,
    options,
    placeholder,
    error,
    hint,
    disabled,
    className,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: readonly SelectOption[];
    /** Empty-value option label, e.g. «اختر البطولة» or «بدون». Omit to force a choice. */
    placeholder?: string;
    error?: string;
    hint?: string;
    disabled?: boolean;
    className?: string;
}) {
    const id = useId();
    return (
        <Field
            label={label}
            error={error}
            hint={hint}
            className={className}
            describedById={id}
        >
            <label htmlFor={id} className="sr-only">
                {label}
            </label>
            <select
                id={id}
                value={value}
                disabled={disabled}
                aria-invalid={error ? true : undefined}
                aria-describedby={
                    error ? `${id}-error` : hint ? `${id}-hint` : undefined
                }
                onChange={(event) => onChange(event.target.value)}
                className={inputClasses}
            >
                {placeholder !== undefined ? (
                    <option value="">{placeholder}</option>
                ) : null}
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
        </Field>
    );
}

/**
 * Searchable picker for long lists (teams, clubs) — a full combobox.
 * Typing filters the options but is NOT a selection: while the typed
 * text differs from the current selection the field is "pending",
 * reported through onPendingChange so the owning form refuses to
 * submit instead of silently saving the old/empty value (the Phase 2
 * «فريق بلا نادي» bug). The typed text is never wiped silently: on
 * blur/Enter an exact (Arabic-normalized) unique match auto-picks,
 * anything else stays visible with a clear error until the admin
 * picks from the suggestions or clears the text. Picking the explicit
 * emptyLabel («بدون نادٍ») remains a real, saveable choice.
 */
export function SearchableSelect({
    label,
    value,
    onChange,
    options,
    placeholder = "ابحث واختر...",
    emptyLabel,
    error,
    hint,
    disabled,
    className,
    onPendingChange,
    onQueryChange,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: readonly SelectOption[];
    placeholder?: string;
    /** When set, an explicit empty choice with this label is offered. */
    emptyLabel?: string;
    error?: string;
    hint?: string;
    disabled?: boolean;
    className?: string;
    /** Fires when typed-but-unpicked text appears/disappears. */
    onPendingChange?: (pending: boolean) => void;
    /** Fires with the raw typed text (null after a pick). */
    onQueryChange?: (query: string | null) => void;
}) {
    const id = useId();
    const listboxId = `${id}-listbox`;
    const [query, setQuery] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [showPendingError, setShowPendingError] = useState(false);
    const listRef = useRef<HTMLUListElement>(null);

    const selected = options.find((option) => option.value === value);
    const shownQuery = query ?? selected?.label ?? "";
    const pending = isPendingSelection(query, selected?.label);

    const filtered = useMemo(() => {
        const base =
            query === null ||
            normalizeSearch(query) === normalizeSearch(selected?.label ?? "")
                ? options
                : options.filter((option) => matchesSearch(option.label, query));
        return base.slice(0, 40);
    }, [options, query, selected?.label]);

    /** Visible rows: the explicit empty choice first, then matches. */
    const rows = useMemo<SelectOption[]>(
        () =>
            emptyLabel !== undefined
                ? [{ value: "", label: emptyLabel }, ...filtered]
                : [...filtered],
        [emptyLabel, filtered],
    );

    // Report pending transitions to the owning form (submit guard).
    const lastPendingRef = useRef(false);
    useEffect(() => {
        if (lastPendingRef.current !== pending) {
            lastPendingRef.current = pending;
            onPendingChange?.(pending);
        }
        // showPendingError is only read while pending, so it needs no
        // reset here; pick()/resolveTyped() clear it explicitly.
    }, [pending, onPendingChange]);

    // Keep the keyboard-highlighted row visible inside the dropdown.
    useEffect(() => {
        if (!open || activeIndex < 0) return;
        listRef.current
            ?.querySelector(`#${CSS.escape(`${id}-option-${activeIndex}`)}`)
            ?.scrollIntoView({ block: "nearest" });
    }, [open, activeIndex, id]);

    function pick(next: string) {
        onChange(next);
        setQuery(null);
        onQueryChange?.(null);
        setOpen(false);
        setActiveIndex(-1);
        setShowPendingError(false);
    }

    /** Blur/Enter resolution: exact unique match picks, else stay pending. */
    function resolveTyped(): boolean {
        if (query === null) return true;
        const exact = exactOptionMatch(options, query, emptyLabel);
        if (exact) {
            pick(exact.value);
            return true;
        }
        if (pending) setShowPendingError(true);
        return !pending;
    }

    function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
        if (disabled) return;
        switch (event.key) {
            case "ArrowDown":
                event.preventDefault();
                setOpen(true);
                setActiveIndex((index) =>
                    Math.min(index + 1, rows.length - 1),
                );
                break;
            case "ArrowUp":
                event.preventDefault();
                setOpen(true);
                setActiveIndex((index) =>
                    index <= 0 ? rows.length - 1 : index - 1,
                );
                break;
            case "Home":
                if (open) {
                    event.preventDefault();
                    setActiveIndex(0);
                }
                break;
            case "End":
                if (open) {
                    event.preventDefault();
                    setActiveIndex(rows.length - 1);
                }
                break;
            case "Enter": {
                // Never let Enter submit the form from inside the picker:
                // it picks the highlighted/exact option, or surfaces the
                // pending error.
                event.preventDefault();
                if (open && activeIndex >= 0 && rows[activeIndex]) {
                    pick(rows[activeIndex].value);
                } else {
                    resolveTyped();
                    setOpen(false);
                }
                break;
            }
            case "Escape":
                if (open) {
                    event.preventDefault();
                    event.stopPropagation();
                    setOpen(false);
                    setActiveIndex(-1);
                }
                break;
        }
    }

    const visibleError =
        error ?? (pending && showPendingError ? pendingSelectionMessage(label) : undefined);

    return (
        <Field
            label={label}
            error={visibleError}
            hint={hint}
            className={className}
            describedById={id}
        >
            <div className="relative">
                <label htmlFor={id} className="sr-only">
                    {label}
                </label>
                <input
                    id={id}
                    type="text"
                    role="combobox"
                    aria-expanded={open && !disabled}
                    aria-controls={listboxId}
                    aria-autocomplete="list"
                    aria-activedescendant={
                        open && activeIndex >= 0
                            ? `${id}-option-${activeIndex}`
                            : undefined
                    }
                    aria-invalid={visibleError ? true : undefined}
                    aria-describedby={
                        visibleError
                            ? `${id}-error`
                            : hint
                              ? `${id}-hint`
                              : undefined
                    }
                    autoComplete="off"
                    disabled={disabled}
                    value={shownQuery}
                    placeholder={placeholder}
                    onFocus={() => setOpen(true)}
                    onBlur={() => {
                        resolveTyped();
                        setOpen(false);
                        setActiveIndex(-1);
                    }}
                    onKeyDown={onKeyDown}
                    onChange={(event) => {
                        setQuery(event.target.value);
                        onQueryChange?.(event.target.value);
                        setOpen(true);
                        setActiveIndex(-1);
                    }}
                    className={inputClasses}
                />
                {open && !disabled ? (
                    <div className="glass-strong absolute inset-x-0 top-full z-40 mt-1 rounded-card p-1 shadow-glass">
                        <ul
                            ref={listRef}
                            id={listboxId}
                            role="listbox"
                            aria-label={label}
                            className="max-h-64 overflow-y-auto"
                        >
                            {rows.map((option, index) => (
                                <li
                                    key={`${option.value}-${index}`}
                                    id={`${id}-option-${index}`}
                                    role="option"
                                    aria-selected={option.value === value}
                                    onMouseDown={(event) => {
                                        // Pick before blur can resolve/close.
                                        event.preventDefault();
                                        pick(option.value);
                                    }}
                                    onMouseEnter={() => setActiveIndex(index)}
                                    className={`flex min-h-11 cursor-pointer items-center rounded-chip px-3 text-start ${
                                        index === activeIndex ? "bg-white/10" : ""
                                    } ${
                                        option.value === ""
                                            ? "text-ink-soft"
                                            : option.value === value
                                              ? "font-bold text-brand"
                                              : "text-ink"
                                    }`}
                                >
                                    <span className="min-w-0 break-words">
                                        {option.label}
                                    </span>
                                </li>
                            ))}
                        </ul>
                        {filtered.length === 0 ? (
                            <p
                                role="status"
                                className="px-3 py-3 text-sm text-ink-soft"
                            >
                                مفيش نتائج مطابقة للبحث.
                            </p>
                        ) : null}
                    </div>
                ) : null}
            </div>
        </Field>
    );
}

export function SearchInput({
    value,
    onChange,
    placeholder,
    label,
    className = "",
    busy = false,
}: {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    label: string;
    className?: string;
    /** A search is in flight (debounce or fetch): spinner + aria-busy. */
    busy?: boolean;
}) {
    const id = useId();
    return (
        <div className={`min-w-0 ${className}`}>
            <label
                htmlFor={id}
                className="mb-1.5 block text-sm font-bold text-ink-soft"
            >
                {label}
            </label>
            <div className="relative">
                <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-soft" />
                <input
                    id={id}
                    type="search"
                    value={value}
                    placeholder={placeholder}
                    aria-busy={busy || undefined}
                    onChange={(event) => onChange(event.target.value)}
                    className={`${inputClasses} pe-10 ps-10`}
                />
                {busy ? (
                    <>
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute end-3 top-1/2 size-5 -translate-y-1/2 animate-spin rounded-full border-2 border-white/20 border-t-brand"
                        />
                        <span role="status" className="sr-only">
                            جارٍ البحث...
                        </span>
                    </>
                ) : null}
            </div>
        </div>
    );
}

export function Modal({
    title,
    onClose,
    children,
    wide = false,
}: {
    title: string;
    onClose: () => void;
    children: ReactNode;
    wide?: boolean;
}) {
    useEffect(() => {
        function onKey(event: KeyboardEvent) {
            if (event.key === "Escape") onClose();
        }
        document.addEventListener("keydown", onKey);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.removeEventListener("keydown", onKey);
            document.body.style.overflow = previousOverflow;
        };
    }, [onClose]);

    return (
        <div
            className="fixed inset-0 z-[70] flex items-end justify-center bg-navy-950/80 p-0 sm:items-center sm:p-6"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={title}
                className={`surface-solid flex max-h-[92dvh] w-full flex-col rounded-t-panel shadow-glass sm:rounded-panel ${
                    wide ? "max-w-4xl" : "max-w-2xl"
                }`}
            >
                <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
                    <h2 className="min-w-0 break-words font-display text-2xl">
                        {title}
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="إغلاق"
                        className="flex size-11 shrink-0 items-center justify-center rounded-chip text-ink-soft hover:bg-white/10 hover:text-ink"
                    >
                        <CloseIcon className="size-6" />
                    </button>
                </div>
                <div className="min-h-0 overflow-y-auto px-5 py-5">{children}</div>
            </div>
        </div>
    );
}

export function ConfirmDialog({
    title,
    description,
    confirmLabel,
    onConfirm,
    onCancel,
}: {
    title: string;
    description: ReactNode;
    confirmLabel: string;
    onConfirm: () => void;
    onCancel: () => void;
}) {
    return (
        <Modal title={title} onClose={onCancel}>
            <div className="text-ink-soft">{description}</div>
            <div className="mt-6 flex flex-wrap gap-3">
                <button
                    type="button"
                    onClick={onConfirm}
                    className="inline-flex min-h-11 items-center justify-center rounded-chip bg-status-live px-5 font-bold text-navy-900 transition-opacity hover:opacity-90"
                >
                    {confirmLabel}
                </button>
                <Button variant="secondary" onClick={onCancel}>
                    إلغاء
                </Button>
            </div>
        </Modal>
    );
}

/**
 * Delete button for the local-demo sections that live outside the core
 * collections (stats pages, registrations, banner overrides), where
 * DeleteAction's deleteGuard does not apply. Same in-UI ConfirmDialog,
 * with the item name in the title and the effect spelled out.
 * Batch 2 decision (2026-12-26): confirmation only — no undo button
 * was implemented; the dialog copy says so where it matters.
 */
export function ConfirmDeleteButton({
    buttonLabel,
    title,
    description,
    confirmLabel = "أيوه، احذف",
    className,
    onConfirm,
}: {
    buttonLabel: ReactNode;
    title: string;
    description: ReactNode;
    confirmLabel?: string;
    className?: string;
    onConfirm: () => void;
}) {
    const [confirming, setConfirming] = useState(false);

    return (
        <>
            <button
                type="button"
                onClick={() => setConfirming(true)}
                className={className}
            >
                {buttonLabel}
            </button>
            {confirming ? (
                <ConfirmDialog
                    title={title}
                    description={description}
                    confirmLabel={confirmLabel}
                    onConfirm={() => {
                        setConfirming(false);
                        onConfirm();
                    }}
                    onCancel={() => setConfirming(false)}
                />
            ) : null}
        </>
    );
}

/**
 * Delete button wired to the core deleteGuard: blocked deletes explain
 * why, allowed deletes ask for confirmation that spells out the effect.
 */
export function DeleteAction({
    collection,
    id,
    label,
    effect,
    onDeleted,
}: {
    collection: AdminCollection;
    id: string;
    /** Human label recorded in the activity log, e.g. the entity name. */
    label: string;
    /** What deleting this entity means, shown in the confirmation. */
    effect: string;
    onDeleted?: () => void;
}) {
    const { guard, mode, remove, toast } = useAdmin();
    const [confirming, setConfirming] = useState(false);

    function start() {
        const verdict = guard(collection, id);
        if (!verdict.ok) {
            toast(
                verdict.reason ??
                    "مش ممكن حذف العنصر ده دلوقتي لأنه مرتبط ببيانات تانية.",
                "error",
            );
            return;
        }
        setConfirming(true);
    }

    async function confirmDelete() {
        const verdict = await remove(collection, id, label);
        setConfirming(false);
        if (!verdict.ok) {
            toast(
                verdict.reason ?? "تعذّر الحذف لأنه مرتبط ببيانات تانية.",
                "error",
            );
            return;
        }
        toast(
            mode === "database"
                ? `اتحذف «${label}» من قاعدة البيانات.`
                : `اتحذف «${label}» من العرض المحلي.`,
        );
        onDeleted?.();
    }

    return (
        <>
            <button
                type="button"
                onClick={start}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-chip border border-status-live/50 bg-status-live-surface px-4 font-bold text-status-live transition-colors hover:bg-status-live hover:text-navy-900"
            >
                <TrashIcon className="size-5 shrink-0" />
                حذف
            </button>
            {confirming ? (
                <ConfirmDialog
                    title={`حذف «${label}»؟`}
                    description={
                        <>
                            <p>{effect}</p>
                            <p className="mt-2">
                                {mode === "database"
                                    ? "الحذف هيتم من قاعدة البيانات نفسها وهيتسجل في سجل النشاط، ومفيش إعادة تعيين بترجّعه من الداشبورد."
                                    : "الحذف بيتم في وضع العرض المحلي على هذا الجهاز فقط، وتقدر ترجع كل حاجة من «إعادة تعيين البيانات» في النظرة العامة."}
                            </p>
                        </>
                    }
                    confirmLabel="أيوه، احذف"
                    onConfirm={confirmDelete}
                    onCancel={() => setConfirming(false)}
                />
            ) : null}
        </>
    );
}

export function Pagination({
    page,
    pageCount,
    total,
    onPage,
}: {
    page: number;
    pageCount: number;
    total: number;
    onPage: (page: number) => void;
}) {
    if (pageCount <= 1) {
        return (
            <p className="text-sm text-ink-soft">
                إجمالي النتائج: <span className="font-score tabular-nums">{total}</span>
            </p>
        );
    }
    return (
        <nav
            aria-label="ترقيم الصفحات"
            className="flex flex-wrap items-center justify-between gap-3"
        >
            <p className="text-sm text-ink-soft">
                صفحة <span className="font-score tabular-nums">{page}</span> من{" "}
                <span className="font-score tabular-nums">{pageCount}</span> — إجمالي
                النتائج: <span className="font-score tabular-nums">{total}</span>
            </p>
            <div className="flex gap-2">
                <Button
                    variant="secondary"
                    disabled={page <= 1}
                    onClick={() => onPage(page - 1)}
                >
                    السابق
                </Button>
                <Button
                    variant="secondary"
                    disabled={page >= pageCount}
                    onClick={() => onPage(page + 1)}
                >
                    التالي
                </Button>
            </div>
        </nav>
    );
}

/** Slice helper shared by the paginated lists. */
export function paginate<T>(items: readonly T[], page: number, perPage: number) {
    const pageCount = Math.max(1, Math.ceil(items.length / perPage));
    const safePage = Math.min(Math.max(1, page), pageCount);
    return {
        page: safePage,
        pageCount,
        total: items.length,
        items: items.slice((safePage - 1) * perPage, safePage * perPage),
    };
}

/** Card wrapper for admin lists with horizontal scroll safety. */
export function ListCard({ children }: { children: ReactNode }) {
    return (
        <Card variant="solid" className="overflow-hidden">
            {children}
        </Card>
    );
}

export function RowActions({
    onEdit,
    children,
}: {
    onEdit: () => void;
    children?: ReactNode;
}) {
    return (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
                type="button"
                onClick={onEdit}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-chip border border-brand/50 bg-brand/15 px-4 font-bold text-brand transition-colors hover:bg-brand hover:text-navy-900"
            >
                <PencilIcon className="size-5 shrink-0" />
                تعديل
            </button>
            {children}
        </div>
    );
}
