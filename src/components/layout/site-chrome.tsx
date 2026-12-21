"use client";

import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { VisitTracker } from "./visitor-counter";

// Hides the public site header/footer on /admin routes, where the
// dashboard renders its own sidebar/top bar instead. The header and
// footer stay Server Components — they are passed in as children and
// simply not rendered on admin paths.
export function SiteChrome({ children }: { children: ReactNode }) {
    // usePathname is runtime data under Cache Components, so it sits in a
    // Suspense boundary (same pattern as MainNav in the header). The
    // fallback is the public chrome itself: correct everywhere except a
    // brief flash on /admin while the boundary streams in.
    return (
        <Suspense fallback={children}>
            <SiteChromeInner>{children}</SiteChromeInner>
        </Suspense>
    );
}

function SiteChromeInner({ children }: { children: ReactNode }) {
    const pathname = usePathname() ?? "/";
    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
        return null;
    }
    return (
        <>
            <VisitTracker />
            {children}
        </>
    );
}
