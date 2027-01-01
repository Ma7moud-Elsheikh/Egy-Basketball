"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CloseIcon, ShareIcon } from "@/components/ui/icons";
// Type-only import: the 785-line canvas generator loads lazily on the
// first click (Stage 4) instead of riding in every page's initial bundle.
import type { ShareCardPayload } from "./share-card";

export type { ShareCardPayload };

type ShareButtonProps = {
    /** Real data drawn onto the image. See ShareCardPayload in ./share-card. */
    payload: ShareCardPayload;
    /** Text sent with the image / WhatsApp message. */
    shareText: string;
    /** Link sent with the share. Defaults to the current page URL. */
    shareUrl?: string;
    /** Extra classes for the trigger button (placement etc.). */
    className?: string;
};

type Status = "idle" | "loading" | "ready" | "error";

/**
 * «شارك كصورة» button: generates a branded PNG from the payload and opens
 * a preview dialog with download, native share (with the image file, when
 * the device supports it) and a WhatsApp text+link fallback.
 *
 * This is the visitor's own sharing only — it never links to or posts on
 * the client's WhatsApp channel.
 */
export function ShareButton({ payload, shareText, shareUrl, className = "" }: ShareButtonProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const headingId = useId();

    const [status, setStatus] = useState<Status>("idle");
    const [imageUrl, setImageUrl] = useState<string | null>(null);
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [canShareFile, setCanShareFile] = useState(false);
    const [shareFailed, setShareFailed] = useState(false);
    const [resolvedUrl, setResolvedUrl] = useState(shareUrl ?? "");

    // The payload identity, so a changed payload regenerates the image.
    const payloadKey = JSON.stringify(payload);
    const generatedForRef = useRef<string | null>(null);
    const generationRef = useRef(0);

    // Revoke the preview object URL when it is replaced or on unmount.
    useEffect(() => {
        return () => {
            if (imageUrl) URL.revokeObjectURL(imageUrl);
        };
    }, [imageUrl]);

    async function generate() {
        const generation = ++generationRef.current;
        setStatus("loading");
        setShareFailed(false);
        try {
            const { generateShareCard } = await import("./share-card");
            const blob = await generateShareCard(JSON.parse(payloadKey) as ShareCardPayload);
            if (generation !== generationRef.current) return; // superseded
            const file = new File([blob], `egy-basketball-${payload.kind}.png`, { type: "image/png" });
            generatedForRef.current = payloadKey;
            setImageFile(file);
            setImageUrl(URL.createObjectURL(blob));
            setCanShareFile(
                typeof navigator !== "undefined" &&
                    typeof navigator.canShare === "function" &&
                    navigator.canShare({ files: [file] }),
            );
            setStatus("ready");
        } catch {
            if (generation !== generationRef.current) return;
            setStatus("error");
        }
    }

    function openPreview() {
        // Default share link = current page (browser only, so resolved here).
        setResolvedUrl(shareUrl ?? window.location.href);
        const dialog = dialogRef.current;
        if (dialog && !dialog.open) {
            dialog.showModal();
        }
        closeButtonRef.current?.focus();
        if (generatedForRef.current !== payloadKey || status === "error") {
            void generate();
        }
    }

    function closePreview() {
        dialogRef.current?.close();
    }

    async function shareImageFile() {
        if (!imageFile) return;
        setShareFailed(false);
        try {
            await navigator.share({
                files: [imageFile],
                text: shareText,
                url: resolvedUrl || undefined,
            });
        } catch (error) {
            // AbortError = the visitor closed the share sheet; not a failure.
            if (error instanceof DOMException && error.name === "AbortError") return;
            setShareFailed(true);
        }
    }

    const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
        resolvedUrl ? `${shareText}\n${resolvedUrl}` : shareText,
    )}`;

    const primaryClasses =
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-chip bg-brand px-5 font-bold text-navy-900 transition-colors hover:bg-brand-hover";
    const secondaryClasses =
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-chip border border-white/15 bg-white/10 px-5 font-bold text-ink transition-colors hover:bg-white/15";

    return (
        <>
            <button
                type="button"
                onClick={openPreview}
                aria-haspopup="dialog"
                className={`inline-flex min-h-11 items-center gap-2 rounded-chip bg-white/10 px-4 font-medium text-ink transition-colors hover:bg-white/15 ${className}`}
            >
                <ShareIcon className="size-5" />
                شارك كصورة
            </button>

            <dialog
                ref={dialogRef}
                aria-labelledby={headingId}
                onClick={(event) => {
                    // Clicking the backdrop (the dialog element itself) closes it.
                    // Escape and the close button are handled natively / below.
                    if (event.target === dialogRef.current) closePreview();
                }}
                className="m-auto max-h-[92dvh] w-[min(92vw,26rem)] overflow-y-auto rounded-panel border border-white/10 bg-navy-800 p-5 text-ink shadow-glass backdrop:bg-navy-950/70 backdrop:backdrop-blur-sm"
            >
                <div className="flex items-center justify-between gap-3">
                    <h2 id={headingId} className="text-lg font-bold">
                        شارك كصورة
                    </h2>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={closePreview}
                        aria-label="إغلاق"
                        className="inline-flex size-11 items-center justify-center rounded-chip text-ink transition-colors hover:bg-white/10"
                    >
                        <CloseIcon className="size-5" />
                    </button>
                </div>

                <div className="mt-4">
                    {status === "loading" || status === "idle" ? (
                        <div
                            role="status"
                            className="flex aspect-[4/5] flex-col items-center justify-center gap-3 rounded-card bg-navy-900 text-ink-muted"
                        >
                            <span
                                aria-hidden="true"
                                className="size-9 animate-spin rounded-full border-[3px] border-white/15 border-t-brand"
                            />
                            بنجهز الصورة…
                        </div>
                    ) : status === "error" ? (
                        <div
                            role="alert"
                            className="flex aspect-[4/5] flex-col items-center justify-center gap-4 rounded-card bg-navy-900 px-6 text-center"
                        >
                            <p className="text-ink-soft">
                                ما قدرناش نجهز الصورة. جرّب تاني، أو شارك كنص ورابط على واتساب.
                            </p>
                            <button
                                type="button"
                                onClick={() => void generate()}
                                className={secondaryClasses}
                            >
                                حاول تاني
                            </button>
                        </div>
                    ) : imageUrl ? (
                        // Generated blob preview; next/image cannot optimize blob URLs.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            src={imageUrl}
                            alt={`صورة مشاركة: ${shareText}`}
                            width={1080}
                            height={1350}
                            className="aspect-[4/5] w-full rounded-card object-cover"
                        />
                    ) : null}
                </div>

                {shareFailed ? (
                    <p role="alert" className="mt-3 text-sm text-status-live">
                        المشاركة ما كملتش. نزّل الصورة وشاركها بنفسك، أو استخدم واتساب كنص ورابط.
                    </p>
                ) : null}

                <div className="mt-4 grid gap-2">
                    {status === "ready" && canShareFile ? (
                        <button
                            type="button"
                            onClick={() => void shareImageFile()}
                            className={primaryClasses}
                        >
                            <ShareIcon className="size-5" />
                            مشاركة الصورة
                        </button>
                    ) : null}
                    {status === "ready" && imageUrl ? (
                        <a
                            href={imageUrl}
                            download={`egy-basketball-${payload.kind}.png`}
                            className={canShareFile ? secondaryClasses : primaryClasses}
                        >
                            تنزيل PNG
                        </a>
                    ) : null}
                    <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={secondaryClasses}
                    >
                        مشاركة واتساب (نص + رابط)
                    </a>
                </div>

                <p className="mt-3 text-center text-sm text-ink-muted">
                    الصورة نفسها بتتبعت بزر «مشاركة الصورة» أو بعد تنزيلها؛ واتساب هنا نص ورابط بس.
                </p>
            </dialog>
        </>
    );
}
