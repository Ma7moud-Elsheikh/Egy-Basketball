"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/ui/states";

// Catches unexpected errors inside any page. The header and footer stay on screen.
export default function ErrorPage({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        // Name + digest only: messages can carry submitted data.
        console.error("page error", error.name, error.digest ?? "");
    }, [error]);

    return (
        <main className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
            <ErrorState onRetry={reset} />
        </main>
    );
}
