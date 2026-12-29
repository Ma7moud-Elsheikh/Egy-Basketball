"use client";

import {
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CloseIcon, PencilIcon, SearchIcon, TrashIcon } from "@/components/ui/icons";
import type { AdminCollection } from "@/lib/admin/types";
import { useAdmin } from "./admin-provider";
import { matchesSearch } from "./helpers";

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
}: {
    label: string;
    error?: string;
    hint?: string;
    children: ReactNode;
    className?: string;
}) {
    return (
        <div className={`min-w-0 ${className}`}>
            <span className="mb-1.5 block text-sm font-bold text-ink-soft">
                {label}
            </span>
            {children}
            {hint && !error ? (
                <span className="mt-1 block text-sm text-ink-soft">{hint}</span>
            ) : null}
            {error ? (
                <span role="alert" className="mt-1 block text-sm text-status-live">
                    {error}
                </span>
            ) : null}
        </div>
    );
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
        <Field label={label} error={error} hint={hint} className={className}>
            <label htmlFor={id} className="sr-only">
                {label}
            </label>
            <select
                id={id}
                value={value}
                disabled={disabled}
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
 * Searchable picker for long lists (teams, clubs). Typing filters the
 * options; the chosen value is only set by picking from the list, so an
 * id can never be typed by hand.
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
}) {
    const id = useId();
    const [query, setQuery] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);

    const selected = options.find((option) => option.value === value);
    const shownQuery = query ?? selected?.label ?? "";

    const filtered = useMemo(() => {
        const base =
            query === null || query === selected?.label
                ? options
                : options.filter((option) => matchesSearch(option.label, query));
        return base.slice(0, 40);
    }, [options, query, selected?.label]);

    useEffect(() => {
        function onDocumentClick(event: MouseEvent) {
            if (!rootRef.current?.contains(event.target as Node)) {
                setOpen(false);
                setQuery(null);
            }
        }
        document.addEventListener("mousedown", onDocumentClick);
        return () => document.removeEventListener("mousedown", onDocumentClick);
    }, []);

    function pick(next: string) {
        onChange(next);
        setQuery(null);
        setOpen(false);
    }

    return (
        <Field label={label} error={error} hint={hint} className={className}>
            <div ref={rootRef} className="relative">
                <label htmlFor={id} className="sr-only">
                    {label}
                </label>
                <input
                    id={id}
                    type="text"
                    autoComplete="off"
                    disabled={disabled}
                    value={shownQuery}
                    placeholder={placeholder}
                    onFocus={() => setOpen(true)}
                    onChange={(event) => {
                        setQuery(event.target.value);
                        setOpen(true);
                    }}
                    className={inputClasses}
                />
                {open && !disabled ? (
                    <ul className="glass-strong absolute inset-x-0 top-full z-40 mt-1 max-h-64 overflow-y-auto rounded-card p-1 shadow-glass">
                        {emptyLabel !== undefined ? (
                            <li>
                                <button
                                    type="button"
                                    onClick={() => pick("")}
                                    className="flex min-h-11 w-full items-center rounded-chip px-3 text-start text-ink-soft hover:bg-white/10"
                                >
                                    {emptyLabel}
                                </button>
                            </li>
                        ) : null}
                        {filtered.length === 0 ? (
                            <li className="px-3 py-3 text-sm text-ink-soft">
                                مفيش نتائج مطابقة للبحث.
                            </li>
                        ) : (
                            filtered.map((option) => (
                                <li key={option.value}>
                                    <button
                                        type="button"
                                        onClick={() => pick(option.value)}
                                        className={`flex min-h-11 w-full items-center rounded-chip px-3 text-start hover:bg-white/10 ${
                                            option.value === value
                                                ? "font-bold text-brand"
                                                : "text-ink"
                                        }`}
                                    >
                                        <span className="min-w-0 break-words">
                                            {option.label}
                                        </span>
                                    </button>
                                </li>
                            ))
                        )}
                    </ul>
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
}: {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    label: string;
    className?: string;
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
                onChange={(event) => onChange(event.target.value)}
                    className={`${inputClasses} ps-10`}
                />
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
