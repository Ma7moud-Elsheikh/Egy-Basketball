import { Suspense } from "react";
import { Logo } from "./logo";
import { MainNav } from "./main-nav";

// Sticky glass header with the logo, the main navigation and the search button.
// The account icon from the design is added later, when authentication exists.
export function Header() {
    return (
        <header className="glass-strong sticky top-0 z-50">
            <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6 lg:h-20 lg:px-8">
                <Logo priority />
                {/* The navigation reads the current path, so it sits in its own Suspense boundary */}
                <Suspense fallback={null}>
                    <MainNav />
                </Suspense>
            </div>
        </header>
    );
}
